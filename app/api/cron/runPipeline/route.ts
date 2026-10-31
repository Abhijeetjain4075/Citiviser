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

  // Keep the protected endpoint explicit for operators who still invoke it
  // manually, but do not schedule it until a licensed discovery adapter exists.
  const error = new DiscoveryProviderNotConfiguredError();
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
