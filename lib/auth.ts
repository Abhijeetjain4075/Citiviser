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

const SESSION_COOKIE_NAME  = "citiviser_token";
const SUPABASE_JWT_SECRET  = process.env.SUPABASE_JWT_SECRET;
// Derive the project ref from the URL if NEXT_PUBLIC_SUPABASE_PROJECT_REF
// isn't set. This keeps token verification working even when the user
// only configured the URL.
const SUPABASE_PROJECT_REF = process.env.NEXT_PUBLIC_SUPABASE_PROJECT_REF
  || (process.env.NEXT_PUBLIC_SUPABASE_URL
        ? (() => {
            try {
              const host = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname;
              if (host.endsWith(".supabase.co") || host.endsWith(".supabase.in")) {
                return host.split(".")[0] || undefined;
              }
            } catch { /* ignore */ }
            return undefined;
          })()
        : undefined);

if (!SUPABASE_JWT_SECRET) {
  // Warn in dev — fail in prod
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "[auth] SUPABASE_JWT_SECRET is required in production. " +
      "Find it in Supabase → Project Settings → API → JWT Secret."
    );
  } else {
    console.warn("[auth] SUPABASE_JWT_SECRET is not set — auth will fail in dev too unless you provide it.");
  }
}

const jwtSecret = SUPABASE_JWT_SECRET
  ? new TextEncoder().encode(SUPABASE_JWT_SECRET)
  : null;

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
      audience: ["authenticated", SUPABASE_PROJECT_REF].filter(Boolean) as any,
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

  const adminEmail = (process.env.ADMIN_EMAIL || process.env.NEXT_PUBLIC_ADMIN_EMAIL)?.toLowerCase();
  const emailLower = payload.email?.toLowerCase();
  const isAdmin =
    payload.app_metadata?.role === "admin" ||
    payload.role === "admin" ||
    (!!adminEmail && !!emailLower && emailLower === adminEmail);

  const isHost =
    isAdmin ||
    payload.app_metadata?.role === "host" ||
    payload.role === "host";

  const caller: Caller = {
    uid,
    email:         payload.email ?? null,
    emailVerified: payload.email_verified === true,
    isAdmin,
    isHost,
    name:          payload.user_metadata?.full_name ?? payload.name,
    photo:         payload.user_metadata?.avatar_url ?? payload.picture,
    role:          payload.app_metadata?.role ?? payload.role,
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
  const c = await verify();
  if (!c.isAdmin) throw new AuthError("Admin access required", "FORBIDDEN");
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
export async function requireApiAuth(request: Request): Promise<Caller | Response> {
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
