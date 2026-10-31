import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 15;

const PRIVATE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

/**
 * Emergency containment for the legacy venue-discovery pipeline.
 *
 * This endpoint intentionally performs no network requests, writes, or
 * retention work. Discovery may only be re-enabled behind an approved,
 * licensed provider adapter and a separately reviewed release.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;

  if (!secret) {
    return NextResponse.json(
      { error: "CRON_SECRET is not configured.", code: "CRON_SECRET_NOT_CONFIGURED" },
      { status: 503, headers: PRIVATE_HEADERS },
    );
  }

  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: PRIVATE_HEADERS },
    );
  }

  return NextResponse.json(
    {
      status: "paused",
      code: "DISCOVERY_DISABLED",
      message: "Venue discovery is paused until an approved licensed provider is configured.",
    },
    { status: 503, headers: PRIVATE_HEADERS },
  );
}
