// proxy.ts — Next.js 16 route protection (replaces middleware.ts)
// Rename: middleware.ts → proxy.ts, export function middleware → export function proxy
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const ADMIN_EMAIL   = process.env.ADMIN_EMAIL ?? "therealabhijeetjain@gmail.com";
const PROTECTED     = ["/admin"];
const AUTH_REQUIRED = ["/host", "/guest", "/booking"];

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const token        = req.cookies.get("citiviser_token")?.value;
  const email        = req.cookies.get("citiviser_email")?.value;

  // ── Admin routes: must be logged in AND be the admin email ──
  if (PROTECTED.some(p => pathname.startsWith(p))) {
    if (!token || email !== ADMIN_EMAIL) {
      const url = req.nextUrl.clone();
      url.pathname = "/";
      url.searchParams.set("auth", "required");
      return NextResponse.redirect(url);
    }
  }

  // ── Auth-required routes: must be logged in ──
  if (AUTH_REQUIRED.some(p => pathname.startsWith(p))) {
    if (!token) {
      const url = req.nextUrl.clone();
      url.pathname = "/";
      url.searchParams.set("auth", "required");
      return NextResponse.redirect(url);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/host/:path*", "/guest/:path*", "/booking/:path*"],
};
