// app/auth/callback/route.ts — Supabase OAuth callback handler
//
// When a user signs in via Google (or any OAuth provider), Supabase
// redirects them to this URL with a PKCE authorization code.
// We exchange the code server-side and write the SSR session cookies via
// @supabase/ssr. The browser is then sent to a dedicated post-auth landing
// page which waits for client-side session hydration before any Next.js
// prefetched/protected navigation can occur.
//
// The actual session validation is in lib/auth.ts; this route just
// establishes the cookie.

import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { AUTH_COOKIE_OPTIONS } from "@/lib/authCookies";

export const dynamic = "force-dynamic";

function safeNext(value: string | null): string {
  return value?.startsWith("/") && !value.startsWith("//") ? value : "/";
}

export async function GET(request: NextRequest) {
  const url      = new URL(request.url);
  const code     = url.searchParams.get("code");
  const flowId   = url.searchParams.get("sb_flow_id");
  const next     = safeNext(url.searchParams.get("next"));
  // Never derive the post-auth origin from the incoming hostname. OAuth can
  // arrive on a Vercel deployment hostname; Citiviser's canonical origin is
  // always the production site URL.
  const configuredOrigin = (process.env.NEXT_PUBLIC_SITE_URL || "https://citiviser.vercel.app").replace(/\/$/, "");
  const origin   = configuredOrigin;
  const redirect = new URL("/auth/complete", origin);
  redirect.searchParams.set("next", next);
  const response = NextResponse.redirect(redirect);

  if (code) {
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)!,
      {
        // Remember-device: OAuth login persists across restarts from day one.
        cookieOptions: AUTH_COOKIE_OPTIONS,
        cookies: {
          getAll() { return request.cookies.getAll(); },
          setAll(toSet) {
            toSet.forEach(({ name, value, options }: any) => {
              response.cookies.set(name, value, options);
            });
          },
        },
      }
    );

    const { error } = await supabase.auth.exchangeCodeForSession(
      code,
      flowId ? { flowId } : undefined
    );
    if (error) {
      return NextResponse.redirect(
        new URL("/?auth_error=Unable+to+complete+sign-in", origin)
      );
    }
  }

  return response;
}
