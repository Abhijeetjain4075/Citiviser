import { NextResponse } from "next/server";
import { checkCronAuth } from "@/lib/cronAuth";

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
  // Shared helper: fails closed when CRON_SECRET is unset and compares in
  // constant time. This route used to string-compare the bearer token itself,
  // which was behaviourally correct but leaked timing and diverged from every
  // other scheduled route.
  const cronAuth = checkCronAuth(request);
  if (!cronAuth.ok) {
    return NextResponse.json(
      {
        error: cronAuth.error,
        ...(cronAuth.status === 503 ? { code: "CRON_SECRET_NOT_CONFIGURED" } : {}),
      },
      { status: cronAuth.status, headers: PRIVATE_HEADERS },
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
