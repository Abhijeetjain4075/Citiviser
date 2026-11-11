// lib/auth.ts — Authentication & authorization (Supabase)
//
// Server authorization delegates token verification to Supabase Auth via
// getClaims(). This is compatible with both legacy symmetric JWTs and the
// current asymmetric signing-key system, including signing-key rotation.

import "server-only";
import { ensureUserRow, IdentityMappingConflictError } from "@/lib/supabase/mirror";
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
  role?: string;
  app_metadata?: { role?: string; provider?: string; [key: string]: unknown };
  user_metadata?: { name?: string; avatar_url?: string; full_name?: string; [key: string]: unknown };
}

async function verify(): Promise<Caller> {
  const payload = (await getServerClaims()) as SupabaseClaims | null;
  if (!payload) throw new AuthError("Missing or invalid authentication token", "UNAUTHENTICATED");

  const uid = payload.sub;
  if (!uid) throw new AuthError("Token missing subject", "INVALID_TOKEN");

  const emailVerified = payload.email_verified === true;
  const isAdmin = payload.app_metadata?.role === "admin" || isBootstrapAdmin(payload.email, emailVerified);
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
    // Profile creation is a prerequisite for operations backed by public.users
    // and its foreign keys. Never return an authenticated Caller when the
    // canonical profile mirror is absent or inconsistent. Avoid logging raw
    // database errors, which may contain personal data or connection details.
    if (err instanceof IdentityMappingConflictError) {
      console.error("[auth] identity mapping conflict; request requires manual review.");
      throw new AuthError(
        "Your account needs a manual identity review before access can be restored. Please contact Citiviser support.",
        "IDENTITY_REVIEW_REQUIRED",
      );
    }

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

export async function requireAuth(): Promise<Caller> { return verify(); }

export async function requireAdmin(): Promise<Caller> {
  let c: Caller;
  try { c = await verify(); }
  catch (e) {
    console.warn("[auth] requireAdmin denied at verify:", e instanceof AuthError ? e.code : "UNKNOWN");
    throw e;
  }
  if (!c.isAdmin) {
    console.warn("[auth] requireAdmin denied: verified caller is not admin;", {
      emailVerified: c.emailVerified,
      role: c.role ?? null,
      bootstrapConfigured: getBootstrapAdminEmail() !== "",
    });
    throw new AuthError("Admin access required", "FORBIDDEN");
  }
  return c;
}

export async function requireHostOrAdmin(): Promise<Caller> {
  const c = await verify();
  if (!c.isAdmin && !c.isHost) throw new AuthError("Host or admin access required", "FORBIDDEN");
  return c;
}

export async function getOptionalCaller(): Promise<Caller | null> {
  try { return await verify(); } catch { return null; }
}

export async function requireApiAuth(_request: Request): Promise<Caller | Response> {
  try { return await verify(); }
  catch (err) {
    if (err instanceof AuthError && err.code === "IDENTITY_REVIEW_REQUIRED") {
      return new Response(JSON.stringify({
        ok: false,
        error: err.message,
        code: err.code,
      }), {
        status: 409,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        },
      });
    }

    if (err instanceof AuthError && err.code === "PROFILE_SYNC_UNAVAILABLE") {
      return new Response(JSON.stringify({
        ok: false,
        error: err.message,
        code: err.code,
      }), {
        status: 503,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
          "Retry-After": "30",
        },
      });
    }

    const message = err instanceof AuthError ? err.message : "Unauthorized";
    return new Response(JSON.stringify({
      ok: false,
      error: message,
      code: err instanceof AuthError ? err.code : "UNAUTHORIZED",
    }), {
      status: 401,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  }
}

export class AuthError extends Error {
  code: string;
  constructor(message: string, code: string) { super(message); this.name = "AuthError"; this.code = code; }
}
