// app/auth/callback/route.ts — Supabase OAuth callback handler
//
// When a user signs in via Google (or any OAuth provider), Supabase
// redirects them to this URL with the session token in the hash.
// We extract the session, write the HttpOnly cookies via @supabase/ssr,
// and bounce the user back to the home page (or to a `?next=` if
// they were trying to reach a specific page).
//
// The actual session validation is in lib/auth.ts; this route just
// establishes the cookie.

import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const url      = new URL(request.url);
  const code     = url.searchParams.get("code");
  const next     = url.searchParams.get("next") ?? "/";
  const origin   = url.origin;
  const redirect = new URL(next, origin);

  if (code) {
    const cookieStore = await cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() { return cookieStore.getAll(); },
          setAll(toSet) {
            try {
              toSet.forEach(({ name, value, options }: any) => {
                cookieStore.set(name, value, options);
              });
            } catch {
              // setAll called from a non-Server Action context — ignore.
            }
          },
        },
      }
    );

    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      return NextResponse.redirect(
        new URL(`/?auth_error=${encodeURIComponent(error.message)}`, origin)
      );
    }
  }

  return NextResponse.redirect(redirect);
}
