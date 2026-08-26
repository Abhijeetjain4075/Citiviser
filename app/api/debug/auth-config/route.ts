// app/api/debug/auth-config/route.ts
//
// Updates the Supabase auth config via direct SQL.
//
// Supabase's GoTrue auth config is in the `auth` schema. We need
// to know which table holds the site_url. The GoTrue source has
// moved between tables over time; the most common candidates are:
//   • auth.config.site_url (older GoTrue)
//   • auth.instances (newer multi-tenant GoTrue)
//
// This endpoint introspects the auth schema, finds the right table,
// updates site_url and uri_allow_list, and verifies.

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

    // 1. List tables in the auth schema
    const tables: any = await sql`
      SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'auth' ORDER BY table_name
    `;
    out.authTables = tables.map((t: any) => t.table_name);
    out.steps.push("list auth schema tables");

    // 2. Find a table that has site_url column
    const cols: any = await sql`
      SELECT table_name, column_name FROM information_schema.columns
       WHERE table_schema = 'auth' AND column_name IN ('site_url', 'uri_allow_list', 'jwt_secret', 'mailer_autoconfirm')
    `;
    out.siteUrlColumns = cols;
    out.steps.push("find site_url columns");

    // 3. Try to UPDATE the candidate tables
    const candidateTables = [...new Set(cols.filter((c: any) => c.column_name === "site_url").map((c: any) => c.table_name))];
    out.candidateTables = candidateTables;
    for (const t of candidateTables) {
      try {
        await sql.unsafe(`UPDATE auth.${t} SET site_url = $1 WHERE true`, [NEW_SITE_URL]);
        if (cols.some((c: any) => c.table_name === t && c.column_name === "uri_allow_list")) {
          await sql.unsafe(`UPDATE auth.${t} SET uri_allow_list = $1 WHERE true`, [NEW_URI_ALLOW_LIST]);
        }
        out.steps.push(`UPDATE auth.${t} OK`);
      } catch (e: any) {
        out.steps.push(`UPDATE auth.${t} FAILED: ${e?.message}`);
      }
    }

    // 4. Read back
    for (const t of candidateTables) {
      try {
        const rows: any = await sql.unsafe(`SELECT * FROM auth.${t} LIMIT 1`);
        out[`after_${t}`] = rows?.[0] ?? null;
      } catch (e: any) { /* ignore */ }
    }
  } catch (e: any) {
    out.error = e?.message;
    out.cause = e?.cause?.message;
  } finally {
    if (sql) await sql.end({ timeout: 1 }).catch(() => {});
  }
  return NextResponse.json(out);
}
