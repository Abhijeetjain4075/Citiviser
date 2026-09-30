// lib/supabase/server.ts — Supabase SERVER-side helpers
//
// This file is server-only. The `import "server-only"` directive at
// the top ensures any attempt to import it from a Client Component
// (or bundle it into the browser) fails the Next.js build.
//
// The functions here are used in:
//   • Server Actions    (lib/auth.ts, lib/supabase/mirror.ts)
//   • API Routes        (app/api/*, app/auth/callback/route.ts)
//   • RSC               (only when you need to read the session)

import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { AUTH_COOKIE_OPTIONS } from "@/lib/authCookies";
import { cookies } from "next/headers";

let _server: SupabaseClient | null = null;\n\nfunction getPublicKey(): string {\n  return process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");\n}\n\nfunction getSecretKey(): string {\n  return process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || requireEnv("SUPABASE_SERVICE_ROLE_KEY");\n}

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) {
    throw new Error(
      `[supabase/server] Missing required env var: ${name}. ` +
      `Add it to your .env (local) or Vercel project settings (production).`
    );
  }
  return v;
}

/**
 * Server-side Supabase client with the SERVICE-ROLE key.
 *
 * NEVER import this in a Client Component — the service-role key
 * bypasses every RLS policy and gives full table access. Use it
 * only in trusted server code (server actions, API routes, RSC).
 */
export function getSupabaseServer(): SupabaseClient {
  if (_server) return _server;
  _server = createClient(
    requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
    getSecretKey(),
    {
      auth: {
        autoRefreshToken: false,
        persistSession:   false,
      },
    }
  );
  return _server;
}

/**
 * Read the current Supabase session on the server.
 *
 * Uses @supabase/ssr to read the cookie jar. Returns null if the
 * user is signed out or the cookie is missing. The cookie itself
 * is set on the browser by the AuthProvider after sign-in.
 */
export async function getServerClaims() {\n  const cookieStore = await cookies();\n  const supabase = createServerClient(requireEnv("NEXT_PUBLIC_SUPABASE_URL"), getPublicKey(), {\n    cookieOptions: AUTH_COOKIE_OPTIONS,\n    cookies: {\n      getAll() { return cookieStore.getAll(); },\n      setAll(toSet: { name: string; value: string; options: Parameters<typeof cookieStore.set>[2] }[]) {\n        try { toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options)); } catch {}\n      },\n    },\n  });\n  const { data, error } = await supabase.auth.getClaims();\n  if (error) return null;\n  return data?.claims ?? null;\n}\n\nexport async function getServerSession() {
  const cookieStore = await cookies();
  const supabase = createServerClient(
    requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
    getPublicKey(),
    {
      // Remember-device: 400d persistent cookies (not session cookies).
      cookieOptions: AUTH_COOKIE_OPTIONS,
      cookies: {
        getAll() { return cookieStore.getAll(); },
        setAll(toSet: { name: string; value: string; options: Parameters<typeof cookieStore.set>[2] }[]) {
          try {
            toSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
          } catch {
            // Called from a Server Component — cookies are read-only,
            // and we just ignore the set attempt.
          }
        },
      },
    }
  );
  const { data, error } = await supabase.auth.getSession();
  if (error) return null;
  return data.session;
}
