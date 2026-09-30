// proxy.ts — Next.js 16 Server-Side Network Boundary (Edge runtime)
//
// Supabase's getClaims() is the single verification primitive here. It
// supports the project's active JWT signing-key system, including asymmetric
// signing and key rotation, instead of hard-coding HS256 + a legacy secret.

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { AUTH_COOKIE_OPTIONS } from "@/lib/authCookies";

const applyTechnicalHeaders = (res: NextResponse) => {
  res.headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  return res;
};

const PROTECTED_ADMIN = ["/admin"];
const PROTECTED_AUTH = ["/host/listings", "/host/bookings", "/host/quote", "/guest", "/booking", "/notification"];
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

async function getVerifiedClaims(req: NextRequest, response: NextResponse): Promise<Record<string, any> | null> {
  if (!SUPABASE_URL || !SUPABASE_KEY) return null;
  const supabase = createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookieOptions: AUTH_COOKIE_OPTIONS,
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (toSet) => toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options)),
    },
  });
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims) return null;
  return data.claims as Record<string, any>;
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const response = NextResponse.next({ request: req });
  const claims = await getVerifiedClaims(req, response);

  function redirectWithCookies(url: URL) {
    const redirect = NextResponse.redirect(url);
    for (const c of response.cookies.getAll()) redirect.cookies.set(c.name, c.value, c as any);
    return applyTechnicalHeaders(redirect);
  }

  function loginRedirect() {
    const url = new URL("https://citiviser.vercel.app/");
    url.searchParams.set("auth", "required");
    url.searchParams.set("next", req.nextUrl.pathname + req.nextUrl.search);
    return redirectWithCookies(url);
  }

  const appMetadata = claims?.app_metadata as { role?: string } | undefined;
  const claimEmail = typeof claims?.email === "string" ? claims.email : null;
  const claimEmailVerified = claims?.email_verified === true;
  const adminEmail = (process.env.ADMIN_EMAIL || process.env.NEXT_PUBLIC_ADMIN_EMAIL || "").trim().toLowerCase();
  const isAdmin = appMetadata?.role === "admin" ||
    (!!adminEmail && !!claimEmail && claimEmail.trim().toLowerCase() === adminEmail && claimEmailVerified);

  if (PROTECTED_ADMIN.some((p) => pathname.startsWith(p)) && (!claims || !isAdmin)) return loginRedirect();
  if (PROTECTED_AUTH.some((p) => pathname.startsWith(p)) && !claims) return loginRedirect();

  return applyTechnicalHeaders(response);
}

export const config = {
  matcher: [
    "/admin/:path*",
    "/host/:path*",
    "/guest/:path*",
    "/booking/:path*",
    "/notification/:path*",
    "/notification",
  ],
};
