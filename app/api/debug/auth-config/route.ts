// app/api/debug/auth-config/route.ts
//
// Updates the Supabase auth config: site_url, additional_redirect_urls.
//
// Default site_url is set to a Vercel preview URL (e.g.
// "https://citiviser-abhijeet-jains-projects-6ef9200f.vercel.app/")
// which means magic-link emails redirect to the wrong domain.
// This endpoint patches the project to use the production domain
// and adds the production callback as an allowed redirect.

import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const out: any = {};

  if (!url || !serviceKey) {
    return NextResponse.json({ error: "missing env" }, { status: 500 });
  }

  // PATCH /auth/v1/admin/config  — set site_url and additional_redirect_urls.
  // This is the documented Supabase admin endpoint for auth config.
  const newConfig = {
    SITE_URL: "https://citiviser.vercel.app",
    URI_ALLOW_LIST:
      "https://citiviser.vercel.app/auth/callback," +
      "https://citiviser.vercel.app/," +
      "https://citiviser-abhijeet-jains-projects-6ef9200f.vercel.app/auth/callback," +
      "https://citiviser-abhijeet-jains-projects-6ef9200f.vercel.app/",
    DISABLE_SIGNUP: false,
    MAILER_AUTOCONFIRM: false,
  };

  try {
    const r = await fetch(`${url}/auth/v1/admin/settings`, {
      method: "PUT",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(newConfig),
    });
    out.status = r.status;
    const body = await r.text();
    try {
      out.body = JSON.parse(body);
    } catch {
      out.body = body.slice(0, 500);
    }
  } catch (e: any) {
    out.error = e?.message;
  }

  return NextResponse.json(out);
}
