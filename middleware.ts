// middleware.ts — server-side route protection for Citiviser
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? "therealabhijeetjain@gmail.com";
const PROTECTED = ["/admin"];
const AUTH_REQUIRED = ["/host", "/guest", "/booking"];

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
      return NextResponse.redirect(url);
    }
  }

  // 2. Auth-required routes: must be logged in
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
  // CRITICAL: Updated matcher to exclude homepage, blog, and static files
  matcher: [
    "/admin/:path*", 
    "/host/:path*", 
    "/guest/:path*", 
    "/booking/:path*"
  ],
};
