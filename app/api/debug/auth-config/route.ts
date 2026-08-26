// app/api/debug/auth-config/route.ts
//
// Inspects and updates Supabase auth config.
//
// Newer Supabase versions use the multi-tenant GoTrue layout where
// the global config (including site_url and uri_allow_list) lives
// in `auth.instances`. We introspect that table and update the
// relevant fields.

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
  if (!dbUrl) return NextResponse.json({ error: "missing DATABASE_URL" }, { status: 500 });
  const out: any = { steps: [] };
  let sql: any;
  try {
    sql = postgres(dbUrl, { prepare: false, idle_timeout: 5 });

    // 1. Inspect auth.instances columns
    const instanceCols: any = await sql`
      SELECT column_name, data_type FROM information_schema.columns
       WHERE table_schema = 'auth' AND table_name = 'instances'
    `;
    out.instanceColumns = instanceCols.map((c: any) => c.column_name);
    out.steps.push("inspect auth.instances");

    // 2. Read current instances
    const instances: any = await sql`SELECT * FROM auth.instances LIMIT 5`;
    out.instances = instances;
    out.steps.push("read auth.instances");

    // 3. Try to update site_url / uri_allow_list on auth.instances
    const cols = new Set(instanceCols.map((c: any) => c.column_name));
    if (cols.has("site_url")) {
      await sql`UPDATE auth.instances SET site_url = ${NEW_SITE_URL} WHERE true`;
      out.steps.push("update site_url on auth.instances");
    } else {
      out.steps.push("auth.instances has no site_url column");
    }
    if (cols.has("uri_allow_list")) {
      await sql`UPDATE auth.instances SET uri_allow_list = ${NEW_URI_ALLOW_LIST} WHERE true`;
      out.steps.push("update uri_allow_list on auth.instances");
    } else {
      out.steps.push("auth.instances has no uri_allow_list column");
    }

    // 4. Re-read
    const after: any = await sql`SELECT * FROM auth.instances LIMIT 1`;
    out.after = after?.[0] ?? null;
  } catch (e: any) {
    out.error = e?.message;
    out.cause = e?.cause?.message;
  } finally {
    if (sql) await sql.end({ timeout: 1 }).catch(() => {});
  }
  return NextResponse.json(out);
}
