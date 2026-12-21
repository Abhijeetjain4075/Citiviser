// proxy.ts — Next.js 16 Server-Side Network Boundary (Node.js runtime by default)
//
// Supabase's getClaims() is the single verification primitive here. It
// supports the project's active JWT signing-key system, including asymmetric
// signing and key rotation, instead of hard-coding HS256 + a legacy secret.

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { AUTH_COOKIE_OPTIONS } from "@/lib/authCookies";
import { resolveRoles } from "@/lib/authPolicy";
import { acceptsSessionClaims } from "@/lib/supabase/claims";
import { isKnownCityRouteSlug } from "@/lib/cityRouteAllowlist";
import { getBaseUrl } from "@/lib/site";

const applyTechnicalHeaders = (res: NextResponse) => {
  res.headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  return res;
};

const ROOT_PAGE_ROUTES = new Set([
  "about",
  "admin",
  "announcements",
  "blog",
  "booking", // Keep the existing auth redirect for the protected booking entry point.
  "contact",
  "guest",
  "help-center",
  "host",
  "notification",
  "offline", // service-worker fallback route (app/offline/route.ts)
  "preferences",
  "privacy",
  "security-policy",
  "terms",
  "venues",
]);

// Public root-level files and metadata routes must bypass the slug guard.
// Keep this inventory aligned with public/ and app metadata/route handlers.
const ROOT_PUBLIC_FILES = new Set([
  "8addc1b12a0e40b0801e90de004ac22f.txt",
  "BingSiteAuth.xml",
  "android-chrome-192x192.png",
  "android-chrome-512x512.png",
  "apple-touch-icon.png",
  "atom.xml",
  "cities.json",
  "favicon-16x16.png",
  "favicon-32x32.png",
  "favicon.ico",
  "feed.xml",
  "google81cba169a708b992.html",
  "humans.txt",
  "llms.txt",
  "logo.png",
  "manifest.json",
  "manifest.webmanifest",
  "og-home.jpg",
  "robots.txt",
  "sitemap.xml",
  "sw.js",
]);

function isUnknownRootSegment(pathname: string): boolean {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length !== 1) return false;

  const [segment] = segments;
  if (ROOT_PAGE_ROUTES.has(segment) || ROOT_PUBLIC_FILES.has(segment)) return false;
  return !isKnownCityRouteSlug(segment);
}

function matchesPathOrDescendant(pathname: string, basePath: string): boolean {
  return pathname === basePath || pathname.startsWith(`${basePath}/`);
}

const PROTECTED_ADMIN = ["/admin"];
const PROTECTED_AUTH = ["/host/listings", "/host/bookings", "/host/quote", "/guest", "/booking", "/notification"];
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

async function getVerifiedClaims(req: NextRequest, response: NextResponse): Promise<Record<string, unknown> | null> {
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
  const claims = data.claims as Record<string, unknown>;
  // Signature and expiry are not enough: the issuer must be this project and
  // the audience must be this application. A subject is required to identify
  // anyone, so an empty one fails closed.
  if (!acceptsSessionClaims(claims, SUPABASE_URL)) return null;
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData?.user || userData.user.id !== claims.sub) return null;
  // Authoritative email-verification state comes from Supabase Auth, not JWT
  // or user-editable metadata.
  claims.email_verified =
    userData.user.email_confirmed_at != null ||
    userData.user.confirmed_at != null;
  if (typeof userData.user.email === "string") claims.email = userData.user.email;
  return claims;
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // AUTH CODE TAKEOVER.
  // Supabase can append its PKCE ?code= to any page (most often the site
  // root) when it falls back to the project's Site URL instead of honouring
  // the /auth/callback path. Nothing on those pages could exchange the code,
  // so the visitor stayed signed out and the credential sat in the address
  // bar. Send the code to the one route that exchanges it server-side and
  // writes the session cookies.
  const authCode = req.nextUrl.searchParams.get("code");
  if (authCode && pathname !== "/auth/callback") {
    const callback = new URL("/auth/callback", getBaseUrl());
    callback.searchParams.set("code", authCode);
    const flowId = req.nextUrl.searchParams.get("sb_flow_id");
    if (flowId) callback.searchParams.set("sb_flow_id", flowId);
    // Preserve the provider's failure signal. A request can carry both
    // `error=access_denied` and a `code`; if the error is dropped here the
    // callback sees only the code and exchanges it. The callback refuses that
    // exchange, so the error must arrive with the code.
    const providerErrorKeys = ["error", "error_code", "error_description"];
    for (const key of providerErrorKeys) {
      const value = req.nextUrl.searchParams.get(key);
      if (value) callback.searchParams.set(key, value);
    }
    const nextUrl = new URL(req.nextUrl.origin + pathname);
    req.nextUrl.searchParams.forEach((value, key) => {
      if (key !== "code" && key !== "sb_flow_id" && !providerErrorKeys.includes(key)) {
        nextUrl.searchParams.set(key, value);
      }
    });
    callback.searchParams.set("next", nextUrl.pathname + nextUrl.search);
    return applyTechnicalHeaders(NextResponse.redirect(callback, 307));
  }

  // Reject unknown single-segment paths before the dynamic [city] route can
  // begin streaming. A page-level notFound() can otherwise retain HTTP 200.
  if (isUnknownRootSegment(pathname)) {
    return applyTechnicalHeaders(new NextResponse("Not Found", {
      status: 404,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "X-Robots-Tag": "noindex",
      },
    }));
  }

  const requiresAdmin = PROTECTED_ADMIN.some((path) => matchesPathOrDescendant(pathname, path));
  const requiresAuth = PROTECTED_AUTH.some((path) => matchesPathOrDescendant(pathname, path));

  // Public pages, valid city routes, and static assets do not need an Auth
  // network round trip. Keep claims verification limited to protected paths.
  const response = NextResponse.next({ request: req });
  if (!requiresAdmin && !requiresAuth) return applyTechnicalHeaders(response);

  const claims = await getVerifiedClaims(req, response);

  function redirectWithCookies(url: URL) {
    const redirect = NextResponse.redirect(url);
    for (const c of response.cookies.getAll()) redirect.cookies.set(c);
    return applyTechnicalHeaders(redirect);
  }

  function loginRedirect() {
    const url = new URL("/", getBaseUrl());
    url.searchParams.set("auth", "required");
    url.searchParams.set("next", req.nextUrl.pathname + req.nextUrl.search);
    return redirectWithCookies(url);
  }

  const appMetadata = claims?.app_metadata as { role?: string } | undefined;
  const claimEmail = typeof claims?.email === "string" ? claims.email : null;
  // Bootstrap-by-email requires a verified email claim; role claims from
  // app_metadata are issued by Supabase Auth itself.
  const claimEmailVerified =
    (claims as { email_verified?: unknown } | null)?.email_verified === true;
  // Same authorization contract as the server: lib/authPolicy.ts.
  const { isAdmin } = resolveRoles({
    appMetadataRole: appMetadata?.role ?? null,
    email: claimEmail,
    emailVerified: claimEmailVerified,
  });

  if (requiresAdmin && (!claims || !isAdmin)) return loginRedirect();
  if (requiresAuth && !claims) return loginRedirect();

  return applyTechnicalHeaders(response);
}

export const config = {
  matcher: [
    // Every page path, including "/" and deep routes: the auth ?code= takeover
    // above must see whatever page Supabase chooses to redirect to.
    "/((?!_next/static|_next/image|.*\\..*).*)",
  ],
};
