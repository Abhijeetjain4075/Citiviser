import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 15;

const PRIVATE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

/**
 * Emergency containment for the legacy Overpass-based venue scraper.
 *
 * The old endpoint performed area-wide POI queries and wrote unverified
 * records into the database. Keep it inert until a licensed provider,
 * provenance model, review workflow, rate limits, and idempotent ingestion
 * pipeline have been separately approved and tested.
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
      message: "The legacy venue scraper is disabled pending provider and data-rights review.",
    },
    { status: 503, headers: PRIVATE_HEADERS },
  );
}
