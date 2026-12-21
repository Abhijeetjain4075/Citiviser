// app/api/venues/route.ts
//
// Public venues API. Returns only canonical public inventory: published,
// verified, host-owned, not deleted, Venue/Stay. A quote-led listing with an
// unknown price is included; its price fields are null. The repository
// projection is guest-safe: no owner UID, host contact, payout, address, KYC or
// moderation data.
//
// SECURITY: do not read venues directly here. One predicate lives in
// db/repo/venues.ts and is shared with the pages, sitemap, feeds, search and
// AI tools. A second query here is how the surfaces drift apart.

import { NextRequest, NextResponse } from "next/server";
import { listPublicVenues } from "@/db/repo/venues";
import { VENUE_CATEGORIES } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VALID_CATEGORIES = new Set<string>(VENUE_CATEGORIES as readonly string[]);

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;

  const parsedLimit = Number.parseInt(sp.get("limit") ?? "12", 10);
  const limit = Number.isFinite(parsedLimit)
    ? Math.min(Math.max(parsedLimit, 1), 50)
    : 12;
  const parsedOffset = Number.parseInt(sp.get("offset") ?? "0", 10);
  const offset = Number.isFinite(parsedOffset) ? Math.max(parsedOffset, 0) : 0;

  const city = sp.get("city")?.trim().slice(0, 80) || undefined;
  const rawCategory = sp.get("category")?.trim() || "";
  const propertyType = VALID_CATEGORIES.has(rawCategory) ? rawCategory : undefined;

  try {
    const venues = await listPublicVenues({ city, propertyType, limit, offset });
    return NextResponse.json(
      { venues },
      {
        headers: {
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
          "X-Content-Type-Options": "nosniff",
        },
      },
    );
  } catch {
    return NextResponse.json(
      { error: "Failed to list venues" },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
