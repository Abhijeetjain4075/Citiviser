// app/api/debug/auth-test/route.ts
//
// End-to-end test of the Supabase auth flow.
//
// 1. ?action=magic-link — sends a magic link to the given email
// 2. ?action=verify — checks that the current Supabase config is valid
// 3. ?action=me — calls /auth/v1/user with the service-role key to
//    confirm the JWT secret matches what Supabase expects.
//
// Use this to verify the auth wiring end-to-end without having to
// click through the LoginModal.

import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const action = sp.get("action") ?? "verify";
  const email  = sp.get("email") ?? "test@example.com";
  const out: any = { action, checkedAt: new Date().toISOString() };

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const jwtSecret = process.env.SUPABASE_JWT_SECRET;

  out.config = {
    supabaseUrl: !!url,
    serviceKey: !!serviceKey,
    anonKey: !!anonKey,
    jwtSecretLen: jwtSecret?.length ?? 0,
    urlPrefix: url?.slice(0, 30) + "...",
  };

  if (action === "verify") {
    // Just confirm we can hit /auth/v1/settings
    try {
      const r = await fetch(`${url}/auth/v1/settings`, {
        headers: { apikey: anonKey!, Authorization: `Bearer ${anonKey}` },
      });
      out.settingsStatus = r.status;
      const body = await r.json();
      out.mailerEnabled = body?.mailer_autoconfirm === false;
      out.providers = Object.keys(body?.external_providers || {});
    } catch (e: any) {
      out.settingsError = e?.message;
    }
    return NextResponse.json(out);
  }

  if (action === "magic-link") {
    // Use the admin API to generate a magic-link (no SMTP needed,
    // returns the link directly). Requires service role.
    try {
      const r = await fetch(`${url}/auth/v1/admin/generate_link`, {
        method: "POST",
        headers: {
          apikey: serviceKey!,
          Authorization: `Bearer ${serviceKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          type: "magiclink",
          email,
          options: { redirect_to: "https://citiviser.vercel.app/auth/callback" },
        }),
      });
      out.status = r.status;
      const body = await r.json();
      // Don't echo the actual magic-link URL (it contains a token).
      out.hasActionLink = !!body?.action_link;
      out.email = body?.user?.email;
      out.userId = body?.user?.id;
      out.aud = body?.user?.aud;
      out.role = body?.user?.role;
      if (body?.action_link) {
        const u = new URL(body.action_link);
        out.tokenType = u.searchParams.get("token") ? "otp" : "unknown";
        out.redirectTo = u.searchParams.get("redirect_to");
      }
      if (body?.msg) out.errorMsg = body.msg;
    } catch (e: any) {
      out.error = e?.message;
    }
    return NextResponse.json(out);
  }

  if (action === "me") {
    // Use the service-role key to call /auth/v1/admin/users
    try {
      const r = await fetch(`${url}/auth/v1/admin/users?page=1&per_page=5`, {
        headers: { apikey: serviceKey!, Authorization: `Bearer ${serviceKey}` },
      });
      out.status = r.status;
      const body = await r.json();
      out.totalUsers = body?.total;
      out.users = (body?.users ?? []).slice(0, 5).map((u: any) => ({
        id: u.id, email: u.email, role: u.role,
        aud: u.aud, createdAt: u.created_at,
      }));
    } catch (e: any) {
      out.error = e?.message;
    }
    return NextResponse.json(out);
  }

  return NextResponse.json(out);
}
