// proxy.ts — Next.js 16 Server-Side Network Boundary (Edge runtime)
//
// CRITICAL SECURITY UPGRADE: the previous version decoded the JWT
// payload with atob() and trusted the `admin` claim WITHOUT verifying
// the signature. An attacker with browser devtools could craft a
// `citiviser_token` cookie containing a JWT with `{admin: true}` and
// bypass the admin gate entirely. The HttpOnly flag only prevents JS
// from reading the cookie — it does NOT prevent the user from
// WRITING their own value.
//
// This rewrite uses lib/edgeAuth.ts, which verifies the JWT signature
// against Firebase's published JWKS (cached for 1h). A forged token
// fails signature verification and the request is rejected at the
// edge.

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { verifyIdTokenEdge, isAdminFromClaims } from "@/lib/edgeAuth";

// =========================================================================
// 1. TECHNICAL SEO & SECURITY HEADERS
// =========================================================================
const applyTechnicalHeaders = (res: NextResponse) => {
  res.headers.set("X-DNS-Prefetch-Control", "on");
  res.headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  res.headers.set("X-Frame-Options", "SAMEORIGIN");
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return res;
};

const PROTECTED_ADMIN  = ["/admin"];
const PROTECTED_AUTH   = ["/host", "/guest", "/booking"];
const COOKIE_NAME      = "citiviser_token";

// 🛠️ Exported function must be named 'proxy' in Next.js 16
export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const token = req.cookies.get(COOKIE_NAME)?.value;

  // 1. Verify signature ONCE per request, then reuse the result.
  const claims = await verifyIdTokenEdge(token);

  // 2. Admin routes: must have a valid signature AND be admin.
  if (PROTECTED_ADMIN.some((p) => pathname.startsWith(p))) {
    if (!isAdminFromClaims(claims)) {
      const url = req.nextUrl.clone();
      url.pathname = "/";
      url.searchParams.set("auth", "required");
      return applyTechnicalHeaders(NextResponse.redirect(url));
    }
  }

  // 3. Auth-required routes: must have ANY valid signature.
  if (PROTECTED_AUTH.some((p) => pathname.startsWith(p))) {
    if (!claims) {
      const url = req.nextUrl.clone();
      url.pathname = "/";
      url.searchParams.set("auth", "required");
      return applyTechnicalHeaders(NextResponse.redirect(url));
    }
  }

  // 4. Pass through with Technical SEO headers applied.
  return applyTechnicalHeaders(NextResponse.next());
}

export const config = {
  // Strict matcher: only the protected routes. Crawlers (Googlebot
  // etc.) hit non-protected paths directly, so they never trigger
  // edge auth.
  matcher: [
    "/admin/:path*",
    "/host/:path*",
    "/guest/:path*",
    "/booking/:path*",
  ],
};
