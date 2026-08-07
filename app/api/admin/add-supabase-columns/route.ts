// app/api/admin/add-supabase-columns/route.ts
//
// One-shot endpoint to add the supabase_uid + entity_type columns
// that the bulk migration is having trouble with. Runs each ALTER
// individually, reports exactly what works and what doesn't.
//
// Idempotent: uses IF NOT EXISTS, safe to re-run.

import { NextRequest, NextResponse } from "next/server";
import postgres from "postgres";

export const runtime = "nodejs";
export const maxDuration = 60;

function checkAuth(req: NextRequest) {
  const expected = process.env.CRON_SECRET;
  if (!expected) return { ok: false, status: 500, error: "CRON_SECRET not configured" };
  const provided = req.headers.get("x-cron-secret") ?? req.nextUrl.searchParams.get("secret");
  if (provided !== expected) return { ok: false, status: 401, error: "Unauthorized" };
  return { ok: true };
}

const STATEMENTS = [
  // users.supabase_uid — critical for the auth linkage
  `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "supabase_uid" text`,
  `CREATE INDEX IF NOT EXISTS "users_supabase_uid_idx" ON "users" ("supabase_uid")`,
  // audit_log — rename target_type/target_id to entity_type/entity_id
  // if the old columns are still there (the 0001 migration expected
  // them to NOT exist). We add the new columns with the right name.
  `ALTER TABLE "audit_log" ADD COLUMN IF NOT EXISTS "entity_type" text`,
  `ALTER TABLE "audit_log" ADD COLUMN IF NOT EXISTS "entity_id"   text`,
  `CREATE INDEX IF NOT EXISTS "audit_log_entity_idx" ON "audit_log" ("entity_type", "entity_id")`,
];

export async function GET(req: NextRequest) {
  const auth = checkAuth(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const url = process.env.DATABASE_URL;
  if (!url) return NextResponse.json({ error: "DATABASE_URL not set" }, { status: 500 });

  const log: string[] = [];
  const results: any[] = [];
  try {
    const sql = postgres(url, { max: 1 });
    log.push("Connected.");
    for (const stmt of STATEMENTS) {
      try {
        await sql.unsafe(stmt);
        results.push({ stmt: stmt.slice(0, 80), ok: true });
      } catch (e: any) {
        results.push({ stmt: stmt.slice(0, 80), ok: false, error: e.message ?? String(e) });
      }
    }
    // Verify
    const cols = await sql`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'users' ORDER BY ordinal_position
    `;
    const auditCols = await sql`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'audit_log' ORDER BY ordinal_position
    `;
    log.push(`users columns: ${cols.map((c: any) => c.column_name).join(", ")}`);
    log.push(`audit_log columns: ${auditCols.map((c: any) => c.column_name).join(", ")}`);
    await sql.end();
    return NextResponse.json({ ok: true, results, log });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err.message ?? String(err), log, results }, { status: 500 });
  }
}

export async function POST(req: NextRequest) { return GET(req); }
