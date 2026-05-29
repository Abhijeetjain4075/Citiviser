// middleware.ts — Next.js 16 Server-Side Network Boundary
// FIX: File renamed from proxy.ts → middleware.ts (Next.js requires this exact filename)
// FIX: Exported function renamed from proxy() → middleware() (Next.js requires this exact name)
// FIX: X-Frame-Options changed from SAMEORIGIN → DENY (matches next.config.mjs, more secure)
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// =========================================================================
// 1. TECHNICAL SEO & SECURITY HEADERS (Omni-Matrix Injection)
// By setting these at the Edge Proxy, every single page on Citiviser 
// becomes inherently secure and optimized for Google's Core Web Vitals.
// =========================================================================
const applyTechnicalHeaders = (res: NextResponse) => {
  res.headers.set("X-DNS-Prefetch-Control", "on"); // Speeds up external link resolution
  res.headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload"); // Forces HTTPS
  res.headers.set("X-Frame-Options", "DENY"); // FIX: Was SAMEORIGIN — DENY is more secure & matches next.config.mjs
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return res;
};

const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? "therealabhijeetjain@gmail.com";
const PROTECTED = ["/admin"];
const AUTH_REQUIRED = ["/host", "/guest", "/booking"];

// FIX: Exported function MUST be named 'middleware' — Next.js ignores any other name.
// The previous name 'proxy' caused ALL route protection to be completely non-functional.
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const token = req.cookies.get("citiviser_token")?.value;
  const email = req.cookies.get("citiviser_email")?.value;

  // 1. Admin routes: must be logged in AND match admin email
  if (PROTECTED.some(p => pathname.startsWith(p))) {
    if (!token || email !== ADMIN_EMAIL) {
      const url = req.nextUrl.clone();
      url.pathname = "/";
      url.searchParams.set("auth", "required");
      return applyTechnicalHeaders(NextResponse.redirect(url));
    }
  }

  // 2. Auth-required routes: must be logged in
  if (AUTH_REQUIRED.some(p => pathname.startsWith(p))) {
    if (!token) {
      const url = req.nextUrl.clone();
      url.pathname = "/";
      url.searchParams.set("auth", "required");
      return applyTechnicalHeaders(NextResponse.redirect(url));
    }
  }

  // 3. Pass through with Technical SEO headers applied
  return applyTechnicalHeaders(NextResponse.next());
}

export const config = {
  // CRITICAL: Strict matcher limits edge compute (GHO) and prevents blocking crawlers
  matcher: [
    "/admin/:path*", 
    "/host/:path*", 
    "/guest/:path*", 
    "/booking/:path*"
  ],
};

