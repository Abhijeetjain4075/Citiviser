// proxy.ts — Next.js 16 Server-Side Network Boundary (Edge runtime)
//
// SECURITY MODEL: the edge verifies the Supabase JWT signature (HS256,
// SUPABASE_JWT_SECRET) via lib/edgeAuth.ts before any protected route is
// served. The original implementation decoded the JWT payload with atob()
// and trusted the `admin` claim WITHOUT verifying the signature — an
// attacker could craft a `citiviser_token` cookie containing `{admin:true}`
// and bypass the admin gate. The HttpOnly flag only prevents JS from
// READING a cookie; it does not prevent the user from WRITING their own
// value. Signature verification kills that class of attack at the edge.
//
// NOTE: edge verification is a UX/defense-in-depth layer. Every privileged
// server action and API route re-verifies the session server-side
// (requireAuth/requireAdmin in lib/auth.ts) — the page-level gate never
// stands alone.

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { AUTH_COOKIE_OPTIONS } from "@/lib/authCookies";

// =========================================================================
// 1. TECHNICAL SEO & SECURITY HEADERS
// =========================================================================
const applyTechnicalHeaders = (res: NextResponse) => {
  // Aligned with next.config.mjs global headers — next.config sets DENY/off;
  // the edge only re-asserts HSTS (cookie-refresh responses bypass next.config). Do NOT weaken framing here.
  res.headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  return res;
};

const PROTECTED_ADMIN  = ["/admin"];
// Public B2B acquisition page `/host` stays open; only dashboards need auth.
const PROTECTED_AUTH   = ["/host/listings", "/host/bookings", "/host/quote", "/guest", "/booking", "/notification"];
const COOKIE_NAME      = "citiviser_token";
const SUPABASE_URL     = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

async function getAccessToken(req: NextRequest, response: NextResponse): Promise<string | null> {
  if (SUPABASE_URL && SUPABASE_ANON_KEY) {
    const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      // Remember-device: refreshed sessions re-persist for 400d.
      cookieOptions: AUTH_COOKIE_OPTIONS,
      cookies: {
        getAll: () => req.cookies.getAll(),
        setAll: (toSet) => {
          toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    });
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) return data.session.access_token;
  }
  return req.cookies.get(COOKIE_NAME)?.value ?? null;
}

// 🛠️ Exported function must be named 'proxy' in Next.js 16
export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const response = NextResponse.next();
  const claims = await getVerifiedClaims(req, response);

  // Preserve refreshed Supabase cookies even when we redirect below.
  function redirectWithCookies(url: URL) {
    const redirect = NextResponse.redirect(url);
    for (const c of response.cookies.getAll()) {
      redirect.cookies.set(c.name, c.value, c as any);
    }
    return applyTechnicalHeaders(redirect);
  }

  function loginRedirect() {
    const url = req.nextUrl.clone();
    const next = req.nextUrl.pathname + req.nextUrl.search;
    url.pathname = "/";
    url.searchParams.set("auth", "required");
    url.searchParams.set("next", next);
    return redirectWithCookies(url);
  }

  // 1. Supabase verifies the access token using the project's active signing
  // key (including asymmetric signing keys). Do not decode or HS256-verify it
  // ourselves.
  const appMetadata = claims?.app_metadata as { role?: string } | undefined;
  const claimEmail = typeof claims?.email === "string" ? claims.email : null;
  const claimEmailVerified = claims?.email_verified === true;
  const adminEmail = (process.env.ADMIN_EMAIL || process.env.NEXT_PUBLIC_ADMIN_EMAIL || "").trim().toLowerCase();
  const isAdmin = appMetadata?.role === "admin" ||
    (!!adminEmail && !!claimEmail && claimEmail.trim().toLowerCase() === adminEmail && claimEmailVerified);

  // 2. Admin routes: must have a valid verified identity AND be admin.
  if (PROTECTED_ADMIN.some((p) => pathname.startsWith(p))) {
    if (!claims || !isAdmin) {
      return loginRedirect();
    }
  }

  // 3. Auth-required routes: must have any valid verified identity.
  if (PROTECTED_AUTH.some((p) => pathname.startsWith(p))) {
    if (!claims) {
      return loginRedirect();
    }
  }

  // 4. Pass through with Technical SEO headers applied.
  return applyTechnicalHeaders(response);
}

export const config = {
  // Strict matcher: only the protected routes. Crawlers (Googlebot
  // etc.) hit non-protected paths directly, so they never trigger
  // edge auth. /track/* stays public by design (capability URLs);
  // /host/quote/* inherits the /host/* gate; /api/* authed per-route.
  matcher: [
    "/admin/:path*",
    "/host/:path*",
    "/guest/:path*",
    "/booking/:path*",
    "/notification/:path*",
    "/notification",
  ],
};
