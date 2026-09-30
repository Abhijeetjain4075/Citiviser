// lib/edgeAuth.ts — Edge-runtime JWT verification (Supabase)
//
// The previous version decoded Firebase JWTs against Google's JWKS.
// Citiviser is now on Supabase for auth, so we verify HS256 tokens
// signed with SUPABASE_JWT_SECRET.
//
// IMPORTANT: SUPABASE_JWT_SECRET must be available at the edge.
// In Vercel, set it in Project Settings → Environment Variables.

import { jwtVerify, type JWTPayload } from "jose";

import { normalizeEmail, getBootstrapAdminEmail } from "./authCookies";

const ADMIN_EMAIL = getBootstrapAdminEmail() || undefined;

function getEdgeJwtSecret(): Uint8Array | null {
  const secret = process.env.SUPABASE_JWT_SECRET;
  if (!secret) return null;
  return new TextEncoder().encode(secret);
}

function getEdgeProjectRef(): string | undefined {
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

export interface EdgeClaims extends JWTPayload {
  email?:         string;
  email_verified?: boolean;
  name?:          string;
  picture?:       string;
  role?:          string;
  app_metadata?:  { role?: string; provider?: string };
  user_metadata?: { name?: string; avatar_url?: string; full_name?: string };
  sub?:           string;
  iat?:           number;
  exp?:           number;
}

export async function verifyIdTokenEdge(jwt: string | null | undefined): Promise<EdgeClaims | null> {
  // Keep this helper as a compatibility surface, but do not implement JWT
  // verification here. Supabase now supports asymmetric ES256/RS256 signing
  // keys, so a hard-coded HS256 + legacy JWT-secret verifier can reject valid
  // production sessions. Proxy performs authoritative verification through
  // supabase.auth.getClaims(), which handles the project's active signing key.
  // This function is intentionally unused by the new proxy path.
  return null;
}

export function isAdminFromClaims(claims: EdgeClaims | null): boolean {
  if (!claims) return false;
  if (claims.app_metadata?.role === "admin") return true;
  if (
    ADMIN_EMAIL &&
    typeof claims.email === "string" &&
    normalizeEmail(claims.email) === ADMIN_EMAIL &&
    claims.email_verified === true
  ) {
    return true;
  }
  return false;
}
