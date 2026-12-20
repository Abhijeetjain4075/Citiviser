// lib/supabase/claims.ts — access-token claim boundary.
//
// @supabase/ssr `getClaims()` verifies the JWT signature (HS256 secret or the
// project JWKS) and its expiry. It does not, on its own, prove that the token
// was issued by THIS Supabase project for THIS application audience. Without
// these checks a token minted by another project, or an OAuth resource token
// whose audience is a different service, would be accepted as a session.
//
// This module is pure so both the request-time helpers and the tests use the
// same rule. Any failure returns false; callers must fail closed.

/** Audience of a normal Supabase Auth session access token. */
export const SESSION_AUDIENCE = "authenticated";

/** Clock skew allowance for the expiry check, in seconds. */
const EXPIRY_LEEWAY_SECONDS = 5;

export function expectedIssuer(supabaseUrl: string): string {
  return `${supabaseUrl.trim().replace(/\/+$/, "")}/auth/v1`;
}

function normalizeIssuer(value: string): string {
  return value.trim().replace(/\/+$/, "");
}

/**
 * True only when the verified claims are a live session token for this project:
 *   • a non-empty `sub`
 *   • `iss` exactly `<project>/auth/v1`
 *   • `aud` is `authenticated` (string or a member of the audience array)
 *   • a numeric `exp` that has not passed
 */
export function acceptsSessionClaims(
  claims: unknown,
  supabaseUrl: string,
  nowSeconds: number = Date.now() / 1000,
): boolean {
  if (!claims || typeof claims !== "object") return false;
  const candidate = claims as Record<string, unknown>;

  const sub = typeof candidate.sub === "string" ? candidate.sub.trim() : "";
  if (!sub) return false;

  const iss = typeof candidate.iss === "string" ? candidate.iss : "";
  if (!iss || normalizeIssuer(iss) !== normalizeIssuer(expectedIssuer(supabaseUrl))) {
    return false;
  }

  const aud = candidate.aud;
  const audienceMatches =
    aud === SESSION_AUDIENCE ||
    (Array.isArray(aud) && aud.includes(SESSION_AUDIENCE));
  if (!audienceMatches) return false;

  const exp = candidate.exp;
  if (typeof exp !== "number" || !Number.isFinite(exp)) return false;
  if (exp + EXPIRY_LEEWAY_SECONDS <= nowSeconds) return false;

  return true;
}
