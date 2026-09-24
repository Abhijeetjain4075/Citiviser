// app/api/auth/session/route.ts
//
// HISTORICAL: this route used to set a Firebase ID-token cookie
// (`citiviser_token`) using adminAuth.verifyIdToken() + Set-Cookie
// from JavaScript. It existed because Firebase Auth on the client
// could not set HttpOnly cookies directly.
//
// With Supabase Auth + @supabase/ssr, the session cookie is set
// automatically on every server response (via the cookies() adapter
// in lib/supabase/server.ts and the createServerClient() config).
// This route is now a no-op kept only for backward compatibility
// with old client code that might still POST a token here.

import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(_req: NextRequest) {
  return NextResponse.json({
    ok: true,
    message: "Supabase SSR sets the session cookie automatically; this route is a no-op.",
  });
}
