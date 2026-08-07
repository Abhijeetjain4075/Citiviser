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

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let _browser: SupabaseClient | null = null;
let _initialized = false;

function readEnv(name: string): string | null {
  try {
    return process.env[name] ?? null;
  } catch {
    return null;
  }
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
  const url = readEnv("NEXT_PUBLIC_SUPABASE_URL");
  const key = readEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  if (!url || !key) {
    if (typeof window !== "undefined") {
      // eslint-disable-next-line no-console
      console.warn(
        "[supabase/client] NEXT_PUBLIC_SUPABASE_URL or " +
        "NEXT_PUBLIC_SUPABASE_ANON_KEY is not set. Auth features " +
        "are disabled until these are added to your Vercel env."
      );
    }
    _browser = null;
    return _browser;
  }
  try {
    _browser = createClient(url, key, {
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
