// app/api/health/route.ts — Database-backed readiness check
//
// Vercel and external monitors poll this endpoint to decide whether
// this instance is ready to serve database-backed application traffic.
//
//   GET /api/health — readiness, 200 only when the PostgreSQL ping succeeds.
//
// This check is rate-limited to 60 req/min to prevent abuse and keep the
// database ping count predictable. It is not a process-only liveness probe.

import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, getClientIP } from "@/lib/rateLimit";
import { pingDb } from "@/db/transaction";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const startedAt = Date.now();

interface ReadyReport {
  ok:      boolean;
  uptime:  number;          // seconds since process start
  version: string;
  checks:  Record<string, { ok: boolean; latencyMs: number; error?: string }>;
}

async function buildReadyReport(): Promise<ReadyReport> {
  const checks: ReadyReport["checks"] = {};
  const t0 = Date.now();
  try {
    const pingSucceeded = await pingDb();
    if (!pingSucceeded) {
      throw new Error("Postgres ping returned false");
    }
    checks.postgres = { ok: true, latencyMs: Date.now() - t0 };
  } catch {
    // poka-yoke: public readiness responses must not disclose database
    // hostnames, credentials, SQL fragments, pooler details or driver errors.
    // Internal diagnostics belong in restricted runtime logs, not this route.
    checks.postgres = {
      ok: false,
      latencyMs: Date.now() - t0,
      error: "Database connection unavailable",
    };
  }

  return {
    ok: Object.values(checks).every((c) => c.ok),
    uptime:  Math.floor((Date.now() - startedAt) / 1000),
    version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "dev",
    checks,
  };
}

export async function GET(req: NextRequest) {
  const rl = await checkRateLimit({ key: `health:${getClientIP(req)}`, max: 60, windowMs: 60 * 1000 });
  if (!rl.allowed) {
    return NextResponse.json({ ok: false, error: "Rate limited" }, { status: 429, headers: { "Cache-Control": "no-store, max-age=0" } });
  }
  const report = await buildReadyReport();
  return NextResponse.json(report, {
    status: report.ok ? 200 : 503,
    headers: {
      // Health endpoints must never be cached.
      "Cache-Control": "no-store, max-age=0",
    },
  });
}
