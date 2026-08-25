// lib/edgeAuth.ts — Edge-runtime JWT verification (Supabase)
//
// The previous version decoded Firebase JWTs against Google's JWKS.
// Citiviser is now on Supabase for auth, so we verify HS256 tokens
// signed with SUPABASE_JWT_SECRET.
//
// IMPORTANT: SUPABASE_JWT_SECRET must be available at the edge.
// In Vercel, set it in Project Settings → Environment Variables.

import { jwtVerify, type JWTPayload } from "jose";

const SUPABASE_JWT_SECRET = process.env.SUPABASE_JWT_SECRET;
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
// ADMIN_EMAIL is the server-only source of truth. If it's missing,
// fall back to NEXT_PUBLIC_ADMIN_EMAIL (which is also exposed to
// the browser via NEXT_PUBLIC_*) so server-side admin checks still
// work even if the user only set the public one.
const ADMIN_EMAIL = process.env.ADMIN_EMAIL
  || process.env.NEXT_PUBLIC_ADMIN_EMAIL
  || undefined;

if (!SUPABASE_JWT_SECRET && process.env.NODE_ENV === "production") {
  throw new Error(
    "[edgeAuth] SUPABASE_JWT_SECRET is required in production. " +
    "Find it in Supabase → Project Settings → API → JWT Secret."
  );
}

const jwtSecret = SUPABASE_JWT_SECRET
  ? new TextEncoder().encode(SUPABASE_JWT_SECRET)
  : null;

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
  if (!jwt || typeof jwt !== "string" || !jwtSecret) return null;
  try {
    const { payload } = await jwtVerify(jwt, jwtSecret, {
      algorithms: ["HS256"],
      audience: ["authenticated", SUPABASE_PROJECT_REF].filter(Boolean) as any,
    });
    return payload as EdgeClaims;
  } catch {
    return null;
  }
}

export function isAdminFromClaims(claims: EdgeClaims | null): boolean {
  if (!claims) return false;
  if (claims.app_metadata?.role === "admin" || claims.role === "admin") return true;
  const adminEmail = ADMIN_EMAIL?.toLowerCase();
  if (adminEmail && typeof claims.email === "string" && claims.email.toLowerCase() === adminEmail) {
    return true;
  }
  return false;
}
