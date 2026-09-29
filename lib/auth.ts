// lib/auth.ts — Authentication & authorization (Supabase + JWT)
//
// This module verifies Supabase-issued JWTs (HS256, signed with
// SUPABASE_JWT_SECRET) on every server action / API route call.
//
// Every server action and API route that touches user data MUST go
// through one of these helpers. They:
//   1. Extract the JWT from the cookie / Authorization header
//   2. Verify the JWT signature (Supabase HS256)
//   3. Reject expired tokens
//   4. Enforce admin/host claims
//   5. Return a typed Caller object the action can use safely
//
// The Caller is then mirrored into public.users (lib/supabase/mirror.ts)
// so the Drizzle FK chain (leads, bookings, notifications) keeps
// working.

import "server-only";
import { cookies, headers } from "next/headers";
import { jwtVerify, type JWTPayload } from "jose";
import { ensureUserRow } from "@/lib/supabase/mirror";
import { getServerSession } from "@/lib/supabase/server";
import { isBootstrapAdmin, getBootstrapAdminEmail } from "@/lib/authCookies";

const SESSION_COOKIE_NAME  = "citiviser_token";
// Lazy secret — never throw at import time so `next build` page-data
// collection (NODE_ENV=production without runtime secrets) succeeds.
// Validation happens per-request in verify() via getJwtSecret().
function getSupabaseProjectRef(): string | undefined {
  const explicit = process.env.NEXT_PUBLIC_SUPABASE_PROJECT_REF;
  if (explicit) return explicit;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return undefined;
  try {
    const host = new URL(url).hostname;
    if (host.endsWith(".supabase.co") || host.endsWith(".supabase.in")) {
      return host.split(".")[0] || undefined;
    }
  } catch { /* ignore */ }
  return undefined;
}

function getJwtSecret(): Uint8Array | null {
  const secret = process.env.SUPABASE_JWT_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      console.error(
        "[auth] SUPABASE_JWT_SECRET is not set — auth will reject with MISCONFIGURED."
      );
    } else {
      console.warn("[auth] SUPABASE_JWT_SECRET is not set — auth will fail unless you provide it.");
    }
    return null;
  }
  return new TextEncoder().encode(secret);
}

export interface Caller {
  uid:           string;
  email:         string | null;
  emailVerified: boolean;
  isAdmin:       boolean;
  isHost:        boolean;
  name?:         string;
  photo?:        string;
  role?:         string;
}

/** Extract a JWT from the request. */
async function extractJwt(): Promise<string | null> {
  const h = await headers();
  const auth = h.get("authorization");
  if (auth && /^Bearer\s+/.test(auth)) {
    return auth.replace(/^Bearer\s+/, "").trim();
  }

  // Supabase SSR stores the access token in its own cookie format. Read it
  // through the official adapter rather than assuming a legacy cookie name.
  const session = await getServerSession();
  if (session?.access_token) return session.access_token;

  // Preserve support for a legacy token while clients migrate to Supabase SSR.
  const c = await cookies();
  return c.get(SESSION_COOKIE_NAME)?.value ?? null;
}

interface SupabaseClaims extends JWTPayload {
  email?:          string;
  email_verified?:  boolean;
  phone?:          string;
  name?:           string;
  picture?:        string;
  role?:           string;
  app_metadata?:   { role?: string; provider?: string };
  user_metadata?:  { name?: string; avatar_url?: string; full_name?: string };
  sub?:            string;
}

/** Verify a Supabase JWT and return the verified claims. */
async function verify(): Promise<Caller> {
  const jwtSecret = getJwtSecret();
  if (!jwtSecret) {
    throw new AuthError("Server is missing SUPABASE_JWT_SECRET", "MISCONFIGURED");
  }
  const token = await extractJwt();
  if (!token) throw new AuthError("Missing authentication token", "UNAUTHENTICATED");

  let payload: SupabaseClaims;
  try {
    const v = await jwtVerify(token, jwtSecret, {
      algorithms: ["HS256"],
      // Supabase's default `aud` is "authenticated" — but newer SDK
      // versions may use the project ref. We accept both.
      audience: ["authenticated", getSupabaseProjectRef()].filter((s): s is string => Boolean(s)),
    });
    payload = v.payload as SupabaseClaims;
  } catch (err) {
    throw new AuthError(
      err instanceof Error && /expired/i.test(err.message)
        ? "Token expired"
        : "Invalid authentication token",
      "INVALID_TOKEN"
    );
  }

  const uid = payload.sub;
  if (!uid) throw new AuthError("Token missing subject", "INVALID_TOKEN");

  const emailVerified = payload.email_verified === true;
  // Break-glass email match requires verified email to prevent squat-takeover
  // before the real admin claims the address. Role claims remain authoritative.
  const isAdmin =
    payload.app_metadata?.role === "admin" ||
    isBootstrapAdmin(payload.email, emailVerified);

  const isHost =
    isAdmin ||
    payload.app_metadata?.role === "host";

  const caller: Caller = {
    uid,
    email:         payload.email ?? null,
    emailVerified,
    isAdmin,
    isHost,
    name:          payload.user_metadata?.full_name ?? payload.name,
    photo:         payload.user_metadata?.avatar_url ?? payload.picture,
    role:          payload.app_metadata?.role ?? undefined,
  };

  // Mirror the user into our public.users table so FK references
  // (leads, bookings, notifications) keep working. This is the
  // "auto-provision on first sign-in" pattern.
  try {
    await ensureUserRow({
      uid:           caller.uid,
      email:         caller.email,
      phone:         payload.phone ?? null,
      name:          caller.name,
      picture:       caller.photo,
      emailVerified: caller.emailVerified,
      role:          isAdmin ? "admin" : (isHost ? "host" : "customer"),
      isAdmin,
      isHost,
    });
  } catch (err) {
    // Don't fail the auth if the mirror insert fails (e.g. on a
    // sign-up where the public.users row is being created in parallel).
    console.error("[auth] ensureUserRow failed:", err);
  }

  return caller;
}

/** Throws if no caller (no token, or invalid). */
export async function requireAuth(): Promise<Caller> {
  return verify();
}

/** Throws if no admin caller. */
export async function requireAdmin(): Promise<Caller> {
  let c: Caller;
  try {
    c = await verify();
  } catch (e) {
    // Reason-coded for Vercel logs: distinguishes bad/expired tokens and
    // missing secrets from genuine non-admin callers (PII-free).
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

/** Throws if no host or admin caller. */
export async function requireHostOrAdmin(): Promise<Caller> {
  const c = await verify();
  if (!c.isAdmin && !c.isHost) {
    throw new AuthError("Host or admin access required", "FORBIDDEN");
  }
  return c;
}

/** For optional auth — returns null instead of throwing. */
export async function getOptionalCaller(): Promise<Caller | null> {
  try { return await verify(); } catch { return null; }
}

/** Authenticate an API request. Returns a 401 Response on failure. */
export async function requireApiAuth(_request: Request): Promise<Caller | Response> {
  try {
    return await verify();
  } catch (err) {
    const message = err instanceof AuthError ? err.message : "Unauthorized";
    return new Response(
      JSON.stringify({ ok: false, error: message, code: "UNAUTHORIZED" }),
      { status: 401, headers: { "Content-Type": "application/json" } }
    );
  }
}

/** Distinguishes auth errors from random throws. */
export class AuthError extends Error {
  code: string;
  constructor(message: string, code: string) {
    super(message);
    this.name = "AuthError";
    this.code = code;
  }
}
