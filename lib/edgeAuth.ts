// lib/edgeAuth.ts — Edge-runtime Firebase ID token verification
//
// The previous proxy.ts decoded the JWT payload with atob() and TRUSTED
// the `admin: true` claim WITHOUT verifying the signature. This was a
// real bypass: anyone with browser devtools could craft a JWT with
// `{ admin: true, email: "anything" }` and gain admin access. The cookie
// being HttpOnly only protects against XSS reading it — it does NOT
// prevent the user from writing their own value.
//
// This module verifies the JWT signature using Firebase's public keys
// (fetched from Google's JWKS endpoint and cached for 1h). It's safe
// to run in the Edge runtime — no Node APIs, no firebase-admin imports.

import { jwtVerify, createRemoteJWKSet, type JWTPayload } from "jose";

const PROJECT_ID = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
                ?? process.env.FIREBASE_ADMIN_PROJECT_ID;

if (!PROJECT_ID) {
  throw new Error(
    "[edgeAuth] Missing NEXT_PUBLIC_FIREBASE_PROJECT_ID. " +
    "Set it to the Firebase project that issues the ID tokens."
  );
}

// Firebase's published JWKS endpoint for ID-token verification.
// The path includes the project ID and matches the issuer `securetoken.google.com/<PROJECT_ID>`.
const JWKS_URL = new URL(
  `https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com`
);
const JWKS = createRemoteJWKSet(JWKS_URL, {
  cacheMaxAge: 3_600_000, // 1 hour
  cooldownDuration: 30_000,
});

const ISSUER = `https://securetoken.google.com/${PROJECT_ID}`;

export interface EdgeClaims extends JWTPayload {
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
  // Custom claims set by the application
  admin?: boolean;
  host?: boolean;
  role?: string;
  // Standard Firebase claims
  user_id?: string;
  sub?: string;
  auth_time?: number;
  iat?: number;
  exp?: number;
}

/**
 * Verify a Firebase ID token at the edge. Returns the verified claims
 * on success, or null on any failure (expired, wrong signature, wrong
 * issuer, missing audience, etc.). Never throws.
 */
export async function verifyIdTokenEdge(idToken: string | null | undefined): Promise<EdgeClaims | null> {
  if (!idToken || typeof idToken !== "string") return null;

  try {
    const { payload } = await jwtVerify(idToken, JWKS, {
      issuer:   ISSUER,
      audience: PROJECT_ID,
      algorithms: ["RS256"],
    });
    return payload as EdgeClaims;
  } catch {
    // Any failure (expired, bad signature, bad issuer, malformed) → null.
    // We intentionally don't surface the error to callers — leaking why
    // a token failed helps attackers.
    return null;
  }
}

/**
 * Determine if a verified claims object represents an admin. Mirrors
 * the server-side `requireAdmin()` logic so the edge and the page
 * handler make the same decision.
 */
export function isAdminFromClaims(claims: EdgeClaims | null): boolean {
  if (!claims) return false;
  if (claims.admin === true) return true;
  const adminEmail = process.env.ADMIN_EMAIL?.toLowerCase();
  if (adminEmail && typeof claims.email === "string" && claims.email.toLowerCase() === adminEmail) {
    return true;
  }
  return false;
}
