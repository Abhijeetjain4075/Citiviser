import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Legacy OSM/Overpass venue harvesting is intentionally disabled.
 *
 * Re-enable only after a documented provider licence/terms review, source
 * attribution, personal-data minimization and retention assessment, an
 * approved commercial data contract, and adversarial ingestion tests.
 * This endpoint must not collect contact details or create unreviewed records
 * while discovery is paused.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: "CRON_SECRET is not configured." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    {
      status: "paused",
      code: "DISCOVERY_PROVIDER_NOT_APPROVED",
      message: "Legacy OSM/Overpass discovery is disabled pending provider licensing and data-governance review.",
    },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}
