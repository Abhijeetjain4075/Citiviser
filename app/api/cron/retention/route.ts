// app/api/cron/retention/route.ts
//
// Enforces the documented log-retention policy (SECURITY.md):
//   error_logs  — 30 days
//   audit_log   — 365 days
//
// Scheduled daily by vercel.json. Protected like every other cron route:
// fail-closed when CRON_SECRET is absent, constant-time bearer comparison.
import { NextResponse } from "next/server";
import { checkCronAuth } from "@/lib/cronAuth";
import { purgeExpiredLogs } from "@/lib/retention";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  const cronAuth = checkCronAuth(request);
  if (!cronAuth.ok) {
    return NextResponse.json(
      { error: cronAuth.error },
      { status: cronAuth.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  const result = await purgeExpiredLogs();

  return NextResponse.json(
    {
      ok: result.ok,
      purged: { errorLogs: result.errors, auditLog: result.audits },
      policy: { errorLogsDays: 30, auditLogDays: 365 },
    },
    { status: result.ok ? 200 : 500, headers: { "Cache-Control": "no-store" } },
  );
}
