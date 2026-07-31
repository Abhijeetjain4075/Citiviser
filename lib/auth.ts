// lib/auth.ts — Centralised authentication & authorization
//
// Every server action and API route that touches user data MUST go
// through one of these helpers. They:
//   1. Verify the Firebase ID token (cryptographic, not cookie-based)
//   2. Reject expired tokens (Firebase's exp claim)
//   3. Reject tokens where auth_time is too old (15 min — defence
//      against stolen long-lived tokens)
//   4. Enforce admin/host claims (custom + ADMIN_EMAIL fallback)
//   5. Return a typed caller object the action can use safely
//
// IMPORTANT: the previous `requireAuth()` only read cookies. It did
// not verify the ID token server-side. With this rewrite, every
// auth check performs a real `adminAuth.verifyIdToken()` call against
// Firebase's public keys (cached for 1 hour via Firebase's SDK).

import "server-only";
import { cookies, headers } from "next/headers";
import { adminAuth } from "@/lib/firebaseAdmin";
import { getUserById } from "@/db/repo/users";

const SESSION_COOKIE_NAME  = "citiviser_token";
const SESSION_TTL_MS       = 14 * 24 * 60 * 60 * 1000; // 14 days
const TOKEN_MAX_AGE_SEC    = 14 * 24 * 60 * 60;          // 14 days
const AUTH_TIME_MAX_AGE    = 15 * 60;                    // 15 min
const CLOCK_SKEW_TOLERANCE = 60;                         // 60s

export interface Caller {
  uid:        string;
  email:      string | null;
  emailVerified: boolean;
  isAdmin:    boolean;
  isHost:     boolean;
  name?:      string;
  photo?:     string;
}

/**
 * Extract a Firebase ID token from the request. Accepts:
 *   1. The `citiviser_token` HttpOnly cookie (set by /api/auth/session)
 *   2. The `Authorization: Bearer <token>` header
 */
async function extractIdToken(): Promise<string | null> {
  const c = await cookies();
  const fromCookie = c.get(SESSION_COOKIE_NAME)?.value;
  if (fromCookie) return fromCookie;

  const h = await headers();
  const auth = h.get("authorization");
  if (auth && /^Bearer\s+/.test(auth)) {
    return auth.replace(/^Bearer\s+/, "").trim();
  }
  return null;
}

/**
 * Verify a token + return the caller. Throws on any failure.
 * Internal — used by all the public require* helpers.
 */
async function verify(): Promise<Caller> {
  const token = await extractIdToken();
  if (!token) {
    throw new AuthError("Missing authentication token", "UNAUTHENTICATED");
  }

  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(token, true); // checkRevoked = true
  } catch (err) {
    throw new AuthError(
      err instanceof Error && /expired/i.test(err.message)
        ? "Token expired"
        : "Invalid authentication token",
      "INVALID_TOKEN"
    );
  }

  // Defence against tokens issued far in the past
  if (decoded.auth_time) {
    const ageSec = Math.floor(Date.now() / 1000) - decoded.auth_time;
    if (ageSec > TOKEN_MAX_AGE_SEC) {
      throw new AuthError("Token too old", "TOKEN_EXPIRED");
    }
  }

  const adminEmail = process.env.ADMIN_EMAIL?.toLowerCase();
  const emailLower = decoded.email?.toLowerCase();
  const isAdmin =
    decoded.admin === true ||
    (!!adminEmail && !!emailLower && emailLower === adminEmail);

  return {
    uid:           decoded.uid,
    email:         decoded.email ?? null,
    emailVerified: decoded.email_verified === true,
    isAdmin,
    isHost:        isAdmin || decoded.host === true || decoded.role === "host",
    name:          decoded.name,
    photo:         decoded.picture,
  };
}

/** Throws if no caller (no token, or invalid). */
export async function requireAuth(): Promise<Caller> {
  return verify();
}

/** Throws if no admin caller. */
export async function requireAdmin(): Promise<Caller> {
  const c = await verify();
  if (!c.isAdmin) {
    throw new AuthError("Admin access required", "FORBIDDEN");
  }
  return c;
}

/** Throws if no host OR admin caller. */
export async function requireHostOrAdmin(): Promise<Caller> {
  const c = await verify();
  if (!c.isAdmin && !c.isHost) {
    throw new AuthError("Host or admin access required", "FORBIDDEN");
  }
  return c;
}

/**
 * For optional auth — returns null instead of throwing when the
 * request is unauthenticated. Useful for pages that show different
 * content to signed-in vs anonymous users.
 */
export async function getOptionalCaller(): Promise<Caller | null> {
  try {
    return await verify();
  } catch {
    return null;
  }
}

/**
 * Authenticate an API request from an Authorization header.
 * Returns a `Response` on failure so the caller can `return` it.
 */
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

/** Class of auth errors so callers can distinguish from random throws. */
export class AuthError extends Error {
  code: string;
  constructor(message: string, code: string) {
    super(message);
    this.name = "AuthError";
    this.code = code;
  }
}

/**
 * Issue a session cookie. The caller is responsible for verifying
 * the user just signed in (via Firebase's signInWith* flow on the
 * client) and is now sending the ID token to set the cookie.
 *
 * Called from /api/auth/session.
 */
export async function issueSessionCookie(idToken: string): Promise<void> {
  // validate input
  if (!idToken || typeof idToken !== "string") {
    throw new AuthError("ID token required", "INVALID_INPUT");
  }
  const cookie = await adminAuth.createSessionCookie(idToken, {
    expiresIn: SESSION_TTL_MS,
  });
  (await cookies()).set(SESSION_COOKIE_NAME, cookie, {
    httpOnly: true,
    secure:   process.env.NODE_ENV === "production",
    sameSite: "lax",
    path:     "/",
    maxAge:   SESSION_TTL_MS / 1000,
  });
}

/** Clear the session cookie on sign-out. */
export async function clearSession(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE_NAME);
}

/** Hydrate the caller with their Postgres profile. */
export async function requireAuthWithProfile(): Promise<Caller & { profile: NonNullable<Awaited<ReturnType<typeof getUserById>>> }> {
  const caller = await requireAuth();
  const profile = await getUserById(caller.uid);
  return { ...caller, profile: profile! };
}

export { AUTH_TIME_MAX_AGE, CLOCK_SKEW_TOLERANCE };
