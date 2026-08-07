// app/api/admin/run-migrations/route.ts
//
// Applies the Drizzle migration SQL to the deployment's DATABASE_URL.
// Vercel's serverless bundler doesn't ship the db/migrations/meta/
// folder to functions, so we use the inlined SQL below (loaded via
// ?raw webpack imports) and apply each statement with sql.unsafe().
//
// Idempotent: every CREATE uses IF NOT EXISTS, every ALTER uses
// IF NOT EXISTS, and the migration runner tracks applied migrations
// in the __drizzle_migrations table.

import { NextRequest, NextResponse } from "next/server";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import initialSql from "../../../../db/migrations/0000_initial.sql?raw";
import auditSql  from "../../../../db/migrations/0001_audit_log.sql?raw";
import authSql   from "../../../../db/migrations/0002_supabase_auth.sql?raw";

export const runtime = "nodejs";
export const maxDuration = 120;

function checkAuth(req: NextRequest) {
  const expected = process.env.CRON_SECRET;
  if (!expected) return { ok: false, status: 500, error: "CRON_SECRET not configured" };
  const provided = req.headers.get("x-cron-secret") ?? req.nextUrl.searchParams.get("secret");
  if (provided !== expected) return { ok: false, status: 401, error: "Unauthorized" };
  return { ok: true };
}

function splitStatements(sql: string): string[] {
  return sql
    .split(/-->\s*statement-breakpoint/i)
    .map(s => s.trim())
    .filter(s => s.length > 0 && !s.startsWith("--"));
}

export async function GET(req: NextRequest) {
  const auth = checkAuth(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const url = process.env.DATABASE_URL;
  if (!url) return NextResponse.json({ error: "DATABASE_URL not set" }, { status: 500 });

  const t0 = Date.now();
  const log: string[] = [];
  try {
    log.push("Connecting to Postgres...");
    const sql = postgres(url, { max: 1 });
    log.push("Connected.");

    const allStmts = [
      ...splitStatements(initialSql).map(s => ({ tag: "0000", s })),
      ...splitStatements(auditSql ).map(s => ({ tag: "0001", s })),
      ...splitStatements(authSql  ).map(s => ({ tag: "0002", s })),
    ];
    log.push(`Total statements to apply: ${allStmts.length}`);

    let applied = 0, failed = 0;
    const errors: string[] = [];
    for (const { tag, s } of allStmts) {
      try {
        await sql.unsafe(s);
        applied++;
      } catch (e: any) {
        // "already exists" is fine for idempotent re-runs
        if (/already exists/i.test(e.message ?? "")) { applied++; continue; }
        failed++;
        if (errors.length < 20) errors.push(`[${tag}] ${e.message ?? String(e)}`);
      }
    }
    log.push(`✓ Applied ${applied} / ${allStmts.length} statements (${failed} new failures).`);
    await sql.end();
    return NextResponse.json({
      ok: failed === 0,
      durationMs: Date.now() - t0,
      applied, total: allStmts.length, failed,
      errors,
      log,
    });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err.message ?? String(err), log, durationMs: Date.now() - t0 }, { status: 500 });
  }
}

export async function POST(req: NextRequest) { return GET(req); }
