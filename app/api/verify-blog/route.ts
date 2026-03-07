// app/api/log-error/route.ts — Receives client-side error reports
// The GlobalErrorBoundary and lib/errorMonitor.ts post here.
// Logs are stored in Firestore errorLogs collection (server-admin-only access).
import { NextRequest, NextResponse } from "next/server";
import { logError }                  from "@/lib/notifications";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    await logError({
      message:   String(body.message ?? "Unknown error").slice(0, 500),
      stack:     String(body.stack   ?? "").slice(0, 2000),
      url:       String(body.url     ?? req.headers.get("referer") ?? "").slice(0, 300),
      uid:       String(body.uid     ?? "").slice(0, 50),
      createdAt: new Date().toISOString(),
    });
    return NextResponse.json({ ok: true });
  } catch {
    // Never error on the error logger — return 200 always
    return NextResponse.json({ ok: true });
  }
}
