import { NextResponse } from "next/server";
import { DiscoveryProviderNotConfiguredError } from "@/automation/discoverVenues";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 15;

const PRIVATE_HEADERS = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET) {
    return NextResponse.json(
      { error: "CRON_SECRET not configured." },
      { status: 503, headers: PRIVATE_HEADERS },
    );
  }
  if (request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: PRIVATE_HEADERS },
    );
  }

  try {
    // Retention is independent of third-party discovery and may continue while
    // prospect acquisition is paused. It must never make the cron look like a
    // successful discovery run.
    try {
      const { purgeExpiredLogs } = await import("@/lib/retention");
      await purgeExpiredLogs();
    } catch (error) {
      console.error("[runPipeline] retention purge failed:", error);
    }

    throw new DiscoveryProviderNotConfiguredError();
  } catch (error) {
    if (error instanceof DiscoveryProviderNotConfiguredError) {
      console.error("[runPipeline] discovery paused:", error.message);
      return NextResponse.json(
        {
          status: "paused",
          code: error.code,
          message: error.message,
          actionRequired: "Integrate an authorized commercial venue-discovery provider and configure its credentials before re-enabling this job.",
        },
        { status: 503, headers: PRIVATE_HEADERS },
      );
    }

    console.error("[runPipeline] unexpected failure:", error);
    return NextResponse.json(
      { error: "Pipeline failed." },
      { status: 500, headers: PRIVATE_HEADERS },
    );
  }
}
