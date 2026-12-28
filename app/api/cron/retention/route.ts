// app/api/cron/retention/route.ts
//
// Daily maintenance cron. It does two things:
//
// 1. Enforces the documented log-retention policy (SECURITY.md):
//      error_logs  — 30 days
//      audit_log   — 365 days
//      venue_verifications.case_reference — 365 days (decision kept)
// 2. Runs the booking expiry sweep (lib/bookingExpiry.ts): expired quotes are
//    marked expired and unverified UTR bookings release their date after the
//    verification window.
//
// Both jobs live in this one scheduled route because the deployment plan keeps
// one daily cron entry. Each job reports independently; a failure in one does
// not hide the result of the other.
//
// Scheduled daily by vercel.json. Protected like every other cron route:
// fail-closed when CRON_SECRET is absent, constant-time bearer comparison.
import { NextResponse } from "next/server";
import { checkCronAuth } from "@/lib/cronAuth";
import { purgeExpiredLogs } from "@/lib/retention";
import { runBookingExpirySweep } from "@/lib/bookingExpiry";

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

  const retention = await purgeExpiredLogs();

  let bookingExpiry: { expiredQuotes: number; expiredBookings: number } | null = null;
  let bookingExpiryOk = true;
  try {
    bookingExpiry = await runBookingExpirySweep();
  } catch (error: unknown) {
    bookingExpiryOk = false;
    console.error("[cron:retention] booking expiry sweep failed:", error instanceof Error ? error.name : typeof error);
  }

  const ok = retention.ok && bookingExpiryOk;
  return NextResponse.json(
    {
      ok,
      purged: {
        errorLogs: retention.errors,
        auditLog: retention.audits,
        verificationEvidence: retention.verificationEvidence,
      },
      bookingExpiry,
      policy: { errorLogsDays: 30, auditLogDays: 365, verificationEvidenceDays: 365 },
    },
    { status: ok ? 200 : 500, headers: { "Cache-Control": "no-store" } },
  );
}
