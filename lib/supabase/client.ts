// lib/supabase/client.ts — Supabase client (browser + server)
//
// The app is now on Supabase for auth + Postgres (we still use Neon's
// HTTP driver for the Drizzle layer because of its connection-pool
// ergonomics; Supabase Postgres works the same way, so we can switch
// the DATABASE_URL to point at the Supabase project without changing
// any Drizzle code).
//
// We provide two client constructors:
//   • getSupabaseBrowser()  — anon-key client for client components
//   • getSupabaseServer()   — service-role client for server actions
//                              and API routes that need to bypass RLS
//
// Auth flow:
//   1. User signs in via supabase.auth.signInWithOAuth({provider: 'google'})
//      or supabase.auth.signInWithOtp({...}) for phone/email
//   2. Supabase sets a session cookie (managed by @supabase/ssr)
//   3. Server actions call requireAuth() (lib/auth.ts) which now
//      verifies the Supabase JWT (HS256, signed with SUPABASE_JWT_SECRET)
//   4. Users table is mirrored from auth.users on first sign-in
//      (lib/supabase/mirror.ts) so we can keep the existing Drizzle
//      schema foreign keys

import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

let _browser: SupabaseClient | null = null;
let _server:  SupabaseClient | null = null;

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) {
    throw new Error(
      `[supabase] Missing required env var: ${name}. ` +
      `Add it to your .env (local) or Vercel project settings (production).`
    );
  }
  return v;
}

/** Server-side Supabase client (service-role, bypasses RLS). */
export function getSupabaseServer(): SupabaseClient {
  if (_server) return _server;
  _server = createClient(
    requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
    {
      auth: {
        autoRefreshToken: false,
        persistSession:   false,
      },
    }
  );
  return _server;
}

/** Browser-side Supabase client (anon key, RLS-enforced). */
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

/** Get the current Supabase session (server-side). */
export async function getServerSession() {
  const cookieStore = await cookies();
  const supabase = createServerClient(
    requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    {
      cookies: {
        getAll() { return cookieStore.getAll(); },
        setAll(toSet) {
          try {
            toSet.forEach(({ name, value, options }: any) => {
              cookieStore.set(name, value, options);
            });
          } catch {
            // Called from a Server Component — ignore.
          }
        },
      },
    }
  );
  const { data, error } = await supabase.auth.getSession();
  if (error) return null;
  return data.session;
}
