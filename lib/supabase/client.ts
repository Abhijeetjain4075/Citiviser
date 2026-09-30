// lib/supabase/client.ts — Supabase CLIENT-side singleton
//
// This file is safe to import from Client Components ("use client").
// It MUST NOT contain anything that pulls in next/headers, fs, or
// other server-only modules. If you need server-side helpers, see
// lib/supabase/server.ts.
//
// Defensive: if the required env vars are missing, this returns
// null instead of throwing. The AuthProvider handles the null
// case gracefully (shows a banner, no crash). This is important
// because missing env vars on Vercel would otherwise take down
// the entire site for every visitor.

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

let _browser: SupabaseClient | null = null;
let _initialized = false;

// These must remain direct property accesses. Next.js only inlines public
// environment variables referenced this way in browser bundles.
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? null;
const SUPABASE_PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? null;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? null;
const SUPABASE_PROJECT_REF = process.env.NEXT_PUBLIC_SUPABASE_PROJECT_REF ?? null;

/**
 * Derive the Supabase project ref from the URL when
 * NEXT_PUBLIC_SUPABASE_PROJECT_REF is not set. The ref is the
 * subdomain of the Supabase URL (e.g. "abcdefg" in
 * "https://abcdefg.supabase.co").
 */
function getSupabaseProjectRef(): string | null {
  if (SUPABASE_PROJECT_REF) return SUPABASE_PROJECT_REF;
  const url = SUPABASE_URL;
  if (!url) return null;
  try {
    const u = new URL(url);
    const host = u.hostname;
    if (host.endsWith(".supabase.co") || host.endsWith(".supabase.in")) {
      return host.split(".")[0] || null;
    }
  } catch { /* invalid URL — fall through */ }
  return null;
}

export function getSupabaseProjectRefOrNull(): string | null {
  return getSupabaseProjectRef();
}

/**
 * Browser-side Supabase client (anon key, RLS-enforced).
 *
 * Returns null if NEXT_PUBLIC_SUPABASE_URL or
 * NEXT_PUBLIC_SUPABASE_ANON_KEY is not set. The AuthProvider
 * handles null and shows a warning instead of crashing.
 *
 * Use this in Client Components only. The anon key is safe to
 * ship to the browser — row-level security is what protects
 * your data.
 */
export function getSupabaseBrowser(): SupabaseClient | null {
  if (_initialized) return _browser;
  _initialized = true;
  const url = SUPABASE_URL;
  const key = SUPABASE_PUBLISHABLE_KEY ?? SUPABASE_ANON_KEY;
  if (!url || !key) {
    if (typeof window !== "undefined") {
      // eslint-disable-next-line no-console
      console.warn(
        "[supabase/client] NEXT_PUBLIC_SUPABASE_URL or " +
        "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/NEXT_PUBLIC_SUPABASE_ANON_KEY is not set. Auth features " +
        "are disabled until these are added to your Vercel env."
      );
    }
    _browser = null;
    return _browser;
  }
  try {
    // The SSR browser client keeps the PKCE verifier and session in the same
    // cookie jar consumed by the callback route, server actions, and proxy.
    _browser = createBrowserClient(url, key, {
      auth: {
        persistSession:     true,
        autoRefreshToken:   true,
        detectSessionInUrl: true,
        flowType:           "pkce",
      },
    });
  } catch (err) {
    if (typeof window !== "undefined") {
      // eslint-disable-next-line no-console
      console.warn("[supabase/client] failed to create client:", err);
    }
    _browser = null;
  }
  return _browser;
}

/**
 * Test whether the Supabase client is configured. Use this to
 * gate auth UI: show a "Sign-in unavailable" banner when this
 * returns false.
 */
export function isSupabaseConfigured(): boolean {
  return getSupabaseBrowser() !== null;
}
