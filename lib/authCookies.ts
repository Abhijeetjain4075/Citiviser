// lib/authCookies.ts — one canonical remember-device cookie policy.
//
// Sessions must survive browser restarts: the SSR cookie jar is the ONLY
// session store (no localStorage), so its lifetime IS the login lifetime.
// @supabase/ssr defaults to ~400d maxAge, but we pin it explicitly here so a
// library default change can never silently log every user out, and so all
// three cookie adapters (server.ts, proxy.ts, auth/callback) share one truth.
import type { CookieOptions } from "@supabase/ssr";

export const AUTH_COOKIE_MAX_AGE = 400 * 24 * 60 * 60; // 400 days (browser cap)

export const AUTH_COOKIE_OPTIONS: CookieOptions = {
  path: "/",
  sameSite: "lax",
  // Secure only in production so http://localhost:3000 OAuth still works.
  secure: process.env.NODE_ENV === "production",
  maxAge: AUTH_COOKIE_MAX_AGE,
};

// Bootstrap admin matching. Trims + lowercases both sides: Vercel env values
// frequently carry pasted whitespace, which silently broke admin access
// (verified incident: ADMIN_EMAIL set yet dashboard unreachable).
export function normalizeEmail(v: string | null | undefined): string {
  return (v ?? "").trim().toLowerCase();
}

export function getBootstrapAdminEmail(): string {
  return normalizeEmail(
    process.env.ADMIN_EMAIL || process.env.NEXT_PUBLIC_ADMIN_EMAIL
  );
}

export function isBootstrapAdmin(
  email: string | null | undefined,
  emailVerified: boolean
): boolean {
  const admin = getBootstrapAdminEmail();
  const me = normalizeEmail(email);
  return !!admin && !!me && emailVerified && me === admin;
}
