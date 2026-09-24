// app/api/health/route.ts — Health, readiness, and liveness checks
//
// Vercel and Kubernetes-style orchestrators poll these endpoints to
// decide when to send traffic to a new instance. We expose:
//
//   GET /api/health          — overall liveness, 200 if the process is up
//   GET /api/health/ready    — readiness, checks DB + external services
//   GET /api/health/live     — identical to /api/health, for k8s conventions
//
// The ready check is rate-limited to 60 req/min to prevent abuse (and
// to keep the DB ping count predictable).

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
    await pingDb();
    checks.postgres = { ok: true, latencyMs: Date.now() - t0 };
  } catch (err) {
    checks.postgres = {
      ok: false,
      latencyMs: Date.now() - t0,
      error: err instanceof Error ? err.message : "unknown",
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
