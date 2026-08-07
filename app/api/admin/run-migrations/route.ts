// app/api/admin/run-migrations/route.ts
//
// Runs the Drizzle migration set against the deployment's DATABASE_URL.
// This is the same as `npm run db:migrate` but exposed as an HTTP
// endpoint so it can be triggered from the sandbox (which doesn't
// have DATABASE_URL).
//
// Idempotent — re-running applies only the migrations that haven't
// been applied yet. Safe to hit multiple times.

import { NextRequest, NextResponse } from "next/server";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

export const runtime = "nodejs";
export const maxDuration = 120;

function checkAuth(req: NextRequest) {
  const expected = process.env.CRON_SECRET;
  if (!expected) return { ok: false, status: 500, error: "CRON_SECRET not configured" };
  const provided = req.headers.get("x-cron-secret") ?? req.nextUrl.searchParams.get("secret");
  if (provided !== expected) return { ok: false, status: 401, error: "Unauthorized" };
  return { ok: true };
}

export async function GET(req: NextRequest) {
  const auth = checkAuth(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const url = process.env.DATABASE_URL;
  if (!url) return NextResponse.json({ error: "DATABASE_URL not set" }, { status: 500 });

  const t0 = Date.now();
  const log: string[] = [];
  try {
    log.push(`Connecting to Postgres (${url.split("@").pop()})...`);
    const sql = postgres(url, { max: 1 });
    const db  = drizzle(sql);
    log.push("Applying migrations from db/migrations/...");
    await migrate(db, { migrationsFolder: "./db/migrations" });
    log.push("✓ Migrations applied.");
    await sql.end();
    return NextResponse.json({
      ok: true,
      durationMs: Date.now() - t0,
      log,
    });
  } catch (err: any) {
    return NextResponse.json({
      ok: false,
      error: err.message ?? String(err),
      log,
      durationMs: Date.now() - t0,
    }, { status: 500 });
  }
}

export async function POST(req: NextRequest) { return GET(req); }
