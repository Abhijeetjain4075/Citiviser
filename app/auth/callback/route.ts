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
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { AUTH_COOKIE_OPTIONS } from "@/lib/authCookies";
import { getBaseUrl } from "@/lib/site";
import { safeNextPath } from "@/lib/authRedirect";

export const dynamic = "force-dynamic";

function failure(origin: string, message: string): NextResponse {
  const url = new URL("/", origin);
  url.searchParams.set("auth_error", message);
  return NextResponse.redirect(url);
}

export async function GET(request: NextRequest) {
  const url      = new URL(request.url);
  const code     = url.searchParams.get("code");
  const flowId   = url.searchParams.get("sb_flow_id");
  const next     = safeNextPath(url.searchParams.get("next"));
  // Never derive the post-auth origin from the incoming hostname. Use the
  // same validated deployment origin as protected-route redirects and metadata.
  const origin = getBaseUrl();
  const redirect = new URL("/auth/complete", origin);
  redirect.searchParams.set("next", next);
  const response = NextResponse.redirect(redirect);

  // Supabase reports a cancelled or refused consent as query parameters, not
  // as a code. Show the visitor a message instead of a silent empty landing.
  // A provider error must win over any code in the same request. Exchanging a
  // code that arrived with an error would complete a sign-in the user refused.
  const providerError = url.searchParams.get("error");
  if (providerError) {
    return failure(
      origin,
      providerError === "access_denied"
        ? "Sign-in was cancelled"
        : "Unable to complete sign-in",
    );
  }

  if (code) {
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)!,
      {
        // Remember-device: OAuth login persists across restarts from day one.
        cookieOptions: AUTH_COOKIE_OPTIONS,
        cookies: {
          getAll() { return request.cookies.getAll(); },
          setAll(toSet: Array<{ name: string; value: string; options?: CookieOptions }>) {
            toSet.forEach(({ name, value, options }) => {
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
    if (error) return failure(origin, "Unable to complete sign-in");
  }

  return response;
}
