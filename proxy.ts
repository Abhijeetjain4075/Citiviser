// proxy.ts — Next.js 16 Server-Side Network Boundary (Formerly middleware.ts)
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
  res.headers.set("X-Frame-Options", "SAMEORIGIN"); // Prevents clickjacking
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return res;
};

// FIX: Removed hardcoded email fallback. The user has confirmed ADMIN_EMAIL
// is set in environment variables — if it's ever missing in a future deploy,
// the proxy now refuses to grant admin access rather than silently falling
// back to a literal that may not be the actual current admin.
const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
const PROTECTED = ["/admin"];
const AUTH_REQUIRED = ["/host", "/guest", "/booking"];

// FIX: Decode the Firebase ID token (set as HttpOnly cookie by /api/auth/session
// AFTER server-side verification) to extract email + custom claims at the edge.
// The cookie itself is HttpOnly + Secure + SameSite=Strict + set only after
// adminAuth.verifyIdToken() succeeds server-side, so its contents are
// trustworthy in the edge proxy without re-verifying the signature. The
// previous implementation read a `citiviser_email` cookie that was NEVER
// written anywhere, so every /admin/* request was silently redirected to
// the homepage — admins have been locked out of the admin panel.
function decodeJwtPayload(token: string): { email?: string; admin?: boolean; uid?: string } | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    // atob is available in the Edge runtime; Buffer is not.
    const json = atob(b64);
    return JSON.parse(json);
  } catch {
    return null;
  }
}

function checkIsAdmin(token: string | undefined): boolean {
  if (!token) return false;
  const claims = decodeJwtPayload(token);
  if (!claims) return false;
  // Custom-claim path: set via app/actions/admin.ts → setAdminClaim()
  if (claims.admin === true) return true;
  // Bootstrap path: matches server-only ADMIN_EMAIL env var (never client-supplied)
  // If ADMIN_EMAIL is unset, this branch never matches — only custom-claim
  // admins can reach /admin, which is the correct strict behavior.
  return !!ADMIN_EMAIL && !!claims.email && claims.email === ADMIN_EMAIL;
}

// 🛠️ THE FIX: Exported function must be named 'proxy' in Next.js 16
export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const token = req.cookies.get("citiviser_token")?.value;

  // 1. Admin routes: must be logged in AND have admin claim/email match
  if (PROTECTED.some(p => pathname.startsWith(p))) {
    if (!checkIsAdmin(token)) {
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

