// lib/auth.ts — Supabase authentication and authorization.
// Web uses the server-side session cookie. Native clients use a verified
// Supabase access token in Authorization: Bearer. Roles are read only from
// trusted app_metadata, never from user-editable user_metadata.

import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { ensureUserRow } from "@/lib/supabase/mirror";
import { getServerClaims } from "@/lib/supabase/server";
import { isBootstrapAdmin, getBootstrapAdminEmail } from "@/lib/authCookies";

export interface Caller {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  isAdmin: boolean;
  isHost: boolean;
  name?: string;
  photo?: string;
  role?: string;
}

interface SupabaseClaims {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  phone?: string;
  name?: string;
  picture?: string;
  app_metadata?: { role?: string; provider?: string; [key: string]: unknown };
  user_metadata?: { name?: string; avatar_url?: string; full_name?: string; [key: string]: unknown };
}

let verifierClient: SupabaseClient | null = null;

function getVerifierClient(): SupabaseClient {
  if (verifierClient) return verifierClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new AuthError("Authentication service is not configured.", "AUTH_CONFIG_MISSING");
  }
  verifierClient = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  return verifierClient;
}

async function buildCaller(payload: SupabaseClaims): Promise<Caller> {
  const uid = payload.sub;
  if (!uid) throw new AuthError("Token missing subject", "INVALID_TOKEN");

  const emailVerified = payload.email_verified === true;
  const isAdmin = payload.app_metadata?.role === "admin" ||
    isBootstrapAdmin(payload.email, emailVerified);
  const isHost = isAdmin || payload.app_metadata?.role === "host";

  const caller: Caller = {
    uid,
    email: payload.email ?? null,
    emailVerified,
    isAdmin,
    isHost,
    name: payload.user_metadata?.full_name ?? payload.user_metadata?.name ?? payload.name,
    photo: payload.user_metadata?.avatar_url ?? payload.picture,
    role: isAdmin ? "admin" : (isHost ? "host" : payload.app_metadata?.role ?? undefined),
  };

  try {
    await ensureUserRow({
      uid: caller.uid,
      email: caller.email,
      phone: payload.phone ?? null,
      name: caller.name,
      picture: caller.photo,
      emailVerified: caller.emailVerified,
      role: isAdmin ? "admin" : (isHost ? "host" : "customer"),
      isAdmin,
      isHost,
    });
  } catch (err) {
    // Do not log raw database errors: they can contain PII or connection data.
    const candidate = err as { code?: unknown; cause?: { code?: unknown } };
    const rawCode = candidate?.code ?? candidate?.cause?.code;
    const code = typeof rawCode === "string" && /^[0-9A-Z_]{1,16}$/.test(rawCode)
      ? rawCode
      : undefined;
    console.error("[auth] profile mirror failed; request blocked.", {
      errorName: err instanceof Error ? err.name : "UnknownError",
      ...(code ? { code } : {}),
    });
    throw new AuthError(
      "Account setup is temporarily unavailable. Please try again.",
      "PROFILE_SYNC_UNAVAILABLE",
    );
  }
  return caller;
}

async function verify(): Promise<Caller> {
  const payload = (await getServerClaims()) as SupabaseClaims | null;
  if (!payload) throw new AuthError("Missing or invalid authentication token", "UNAUTHENTICATED");
  return buildCaller(payload);
}

async function verifyBearer(request: Request): Promise<Caller> {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+([^\s]+)$/i.exec(header);
  if (!match) throw new AuthError("Missing or invalid authentication token", "UNAUTHENTICATED");

  try {
    // Supabase Auth validates the token online; never trust client-decoded JWT claims.
    const { data, error } = await getVerifierClient().auth.getUser(match[1]);
    if (error || !data.user) {
      throw new AuthError("Missing or invalid authentication token", "UNAUTHENTICATED");
    }
    const user = data.user;
    return buildCaller({
      sub: user.id,
      email: user.email ?? undefined,
      email_verified: Boolean(user.email_confirmed_at),
      phone: user.phone ?? undefined,
      app_metadata: user.app_metadata as SupabaseClaims["app_metadata"],
      user_metadata: user.user_metadata as SupabaseClaims["user_metadata"],
    });
  } catch (error) {
    if (error instanceof AuthError) throw error;
    throw new AuthError("Authentication service is temporarily unavailable.", "AUTH_UNAVAILABLE");
  }
}

export async function requireAuth(): Promise<Caller> {
  return verify();
}

export async function requireAdmin(): Promise<Caller> {
  let caller: Caller;
  try {
    caller = await verify();
  } catch (error) {
    console.warn("[auth] requireAdmin denied at verify:", error instanceof AuthError ? error.code : "UNKNOWN");
    throw error;
  }
  if (!caller.isAdmin) {
    console.warn("[auth] requireAdmin denied: verified caller is not admin;", {
      emailVerified: caller.emailVerified,
      role: caller.role ?? null,
      bootstrapConfigured: getBootstrapAdminEmail() !== "",
    });
    throw new AuthError("Admin access required", "FORBIDDEN");
  }
  return caller;
}

export async function requireHostOrAdmin(): Promise<Caller> {
  const caller = await verify();
  if (!caller.isAdmin && !caller.isHost) {
    throw new AuthError("Host or admin access required", "FORBIDDEN");
  }
  return caller;
}

export async function getOptionalCaller(): Promise<Caller | null> {
  try { return await verify(); } catch { return null; }
}

/** Missing bearer is an anonymous guest; a supplied invalid bearer is rejected. */
export async function getOptionalApiCaller(request: Request): Promise<Caller | null> {
  if (!request.headers.has("authorization")) return null;
  return verifyBearer(request);
}

/** Accepts a verified native Bearer token or the existing web session cookie. */
export async function requireApiAuth(request: Request): Promise<Caller | Response> {
  try {
    return request.headers.has("authorization") ? await verifyBearer(request) : await verify();
  } catch (error) {
    const authError = error instanceof AuthError
      ? error
      : new AuthError("Unauthorized", "UNAUTHORIZED");
    if (authError.code === "PROFILE_SYNC_UNAVAILABLE" || authError.code === "AUTH_UNAVAILABLE") {
      return new Response(JSON.stringify({
        ok: false, error: authError.message, code: authError.code,
      }), {
        status: 503,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
          "Retry-After": "30",
        },
      });
    }
    return new Response(JSON.stringify({
      ok: false, error: authError.message, code: authError.code,
    }), {
      status: 401,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }
}

export class AuthError extends Error {
  code: string;
  constructor(message: string, code: string) {
    super(message);
    this.name = "AuthError";
    this.code = code;
  }
}
