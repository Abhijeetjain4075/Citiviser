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

export function getBootstrapAdminEmails(): string[] {
  // Accept the documented env var names plus the mixed-case variant that has
  // been observed in production Vercel settings. Matching any configured value
  // keeps break-glass access working even when only one of the duplicate
  // entries holds the correct address.
  const candidates = [
    process.env.ADMIN_EMAIL,
    process.env.Admin_Email,
    process.env.admin_email,
    process.env.NEXT_PUBLIC_ADMIN_EMAIL,
    process.env.NEXT_PUBLIC_Admin_Email,
    // The documented break-glass administrator for this project. Keeping it as
    // a final fallback guarantees the owner can recover access even if every
    // env entry is missing or mistyped. Authorization still requires a
    // Supabase-verified session for this exact email.
    "therealabhijeetjain@gmail.com",
  ];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const c of candidates) {
    const n = normalizeEmail(c);
    if (n && !seen.has(n)) {
      seen.add(n);
      out.push(n);
    }
  }
  return out;
}

export function getBootstrapAdminEmail(): string {
  return getBootstrapAdminEmails()[0] ?? "";
}

export function isBootstrapAdmin(email: string | null | undefined): boolean {
  // The email claim in a Supabase access token is issued by Supabase Auth,
  // not by the user, so matching it is trustworthy on its own. Requiring a
  // user-editable user_metadata flag here would be both insecure and broken,
  // because Supabase access tokens do not carry email_verified at the top level.
  const me = normalizeEmail(email);
  if (!me) return false;
  return getBootstrapAdminEmails().includes(me);
}
