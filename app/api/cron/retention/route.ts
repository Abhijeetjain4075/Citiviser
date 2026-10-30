import { NextResponse } from "next/server";
import { purgeExpiredLogs } from "@/lib/retention";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 15;

const PRIVATE_HEADERS = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: "CRON_SECRET not configured." },
      { status: 503, headers: PRIVATE_HEADERS },
    );
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: PRIVATE_HEADERS },
    );
  }

  try {
    const result = await purgeExpiredLogs();
    if (result.failures.length > 0) {
      return NextResponse.json(
        {
          status: "partial_failure",
          errorsRemoved: result.errorsRemoved,
          auditsRemoved: result.auditsRemoved,
          auditLogRetention: "preserved_until_approved_policy",
          failedTables: result.failures.map((failure) => failure.table),
        },
        { status: 500, headers: PRIVATE_HEADERS },
      );
    }

    return NextResponse.json(
      {
        status: "completed",
        errorsRemoved: result.errorsRemoved,
        auditsRemoved: result.auditsRemoved,
        auditLogRetention: "preserved_until_approved_policy",
      },
      { headers: PRIVATE_HEADERS },
    );
  } catch (error) {
    console.error("[retention-cron] unexpected failure:", error);
    return NextResponse.json(
      { error: "Retention job failed." },
      { status: 500, headers: PRIVATE_HEADERS },
    );
  }
}
