// lib/supabase/client.ts — Supabase CLIENT-side singleton
//
// This file is safe to import from Client Components ("use client").
// It MUST NOT contain anything that pulls in next/headers, fs, or
// other server-only modules. If you need server-side helpers, see
// lib/supabase/server.ts.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let _browser: SupabaseClient | null = null;

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) {
    throw new Error(
      `[supabase/client] Missing required env var: ${name}. ` +
      `Add it to your .env (local) or Vercel project settings (production).`
    );
  }
  return v;
}

/**
 * Browser-side Supabase client (anon key, RLS-enforced).
 *
 * Use this in Client Components only. The anon key is safe to ship
 * to the browser — row-level security is what protects your data.
 */
export function getSupabaseBrowser(): SupabaseClient {
  if (_browser) return _browser;
  _browser = createClient(
    requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    {
      auth: {
        persistSession:     true,
        autoRefreshToken:   true,
        detectSessionInUrl: true,
        flowType:           "pkce",
      },
    }
  );
  return _browser;
}
