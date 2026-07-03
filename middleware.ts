// middleware.ts — Route-level authentication enforcement
// FIX P3-5: Previously there was no middleware.ts, meaning every protected page
// had to implement its own auth check. A new page added without an auth check
// would ship publicly accessible with no safety net.
//
// This middleware enforces auth at the routing layer BEFORE any page renders,
// providing a platform-level safety net independent of per-page checks.
//
// NOTE: /host/quote is deliberately excluded — it uses Phone OTP verification
// (for unclaimed venues) or Google login (for claimed venues) handled within
// the page itself. The magic URL serves as the first authentication factor.
import { NextRequest, NextResponse } from "next/server";

// Routes requiring an authenticated session cookie
const PROTECTED_PREFIXES = [
  "/host",
  "/guest",
  "/admin",
  "/booking",
  "/track",
];

// Exceptions within protected prefixes — accessible without cookie
const PUBLIC_EXCEPTIONS = [
  "/host/quote",   // OTP-gated within the page
];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Check if this path starts with a protected prefix
  const isProtected = PROTECTED_PREFIXES.some(p => pathname.startsWith(p));
  if (!isProtected) return NextResponse.next();

  // Allow public exceptions within protected prefixes
  const isException = PUBLIC_EXCEPTIONS.some(e => pathname.startsWith(e));
  if (isException) return NextResponse.next();

  // Check for the HttpOnly session cookie set by /api/auth/session
  const token = req.cookies.get("citiviser_token")?.value;
  if (!token) {
    // Redirect to login, preserving the original destination for post-login redirect
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Cookie exists — full token verification happens in requireAuth() per-page
  // Middleware only checks presence to avoid cold-start latency from Admin SDK calls
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/host/:path*",
    "/guest/:path*",
    "/admin/:path*",
    "/booking/:path*",
    "/track/:path*",
  ],
};
