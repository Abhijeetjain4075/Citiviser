// app/api/debug/auth-config/route.ts
//
// Updates the Supabase auth config: site_url, additional_redirect_urls.
//
// Default site_url is set to a Vercel preview URL (e.g.
// "https://citiviser-abhijeet-jains-projects-6ef9200f.vercel.app/")
// which means magic-link emails redirect to the wrong domain.
// This endpoint patches the project to use the production domain
// and adds the production callback as an allowed redirect.
//
// We can't do this via the REST admin API (404) so we write
// directly to the auth.config table that Supabase GoTrue uses
// internally. The values are picked up on the next config reload.

import { NextResponse } from "next/server";
import postgres from "postgres";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NEW_SITE_URL = "https://citiviser.vercel.app";
const NEW_URI_ALLOW_LIST = [
  "https://citiviser.vercel.app/auth/callback",
  "https://citiviser.vercel.app/",
  "https://citiviser-abhijeet-jains-projects-6ef9200f.vercel.app/auth/callback",
  "https://citiviser-abhijeet-jains-projects-6ef9200f.vercel.app/",
].join(",");

export async function GET() {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    return NextResponse.json({ error: "missing DATABASE_URL" }, { status: 500 });
  }
  const out: any = { steps: [] };
  let sql: any;
  try {
    sql = postgres(dbUrl, { prepare: false, idle_timeout: 5 });
    // Show current values
    const before: any = await sql`SELECT * FROM auth.config LIMIT 1`;
    out.before = before?.[0] ?? null;
    out.steps.push("read current config");

    // Update site_url and uri_allow_list. Use a single statement so
    // either both fields land or neither does.
    await sql`
      UPDATE auth.config SET
        site_url = ${NEW_SITE_URL},
        uri_allow_list = ${NEW_URI_ALLOW_LIST}
      WHERE true
    `;
    out.steps.push("update site_url + uri_allow_list");

    // Verify
    const after: any = await sql`SELECT site_url, uri_allow_list, mailer_autoconfirm, jwt_expiry FROM auth.config LIMIT 1`;
    out.after = after?.[0] ?? null;
    out.steps.push("verify");
  } catch (e: any) {
    out.error = e?.message;
    out.cause = e?.cause?.message;
  } finally {
    if (sql) await sql.end({ timeout: 1 }).catch(() => {});
  }
  return NextResponse.json(out);
}
