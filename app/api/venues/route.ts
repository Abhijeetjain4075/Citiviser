// app/api/venues/route.ts
//
// Public venues API. Returns the list of published venues with
// optional ?city, ?category, ?limit filters. Postgres-backed via Drizzle.
// SECURITY: explicit public column projection — the list endpoint must
// never leak host contact/payment rows (ownerEmail, ownerPhone, hostUpiId,
// ownerUid, seo internals). Mirrors the [id] route's projection.

import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { venues } from "@/db/schema";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { VENUE_CATEGORIES } from "@/lib/utils";
import type { VenueCategory } from "@/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Enum-aligned category filter: an invalid ?category previously threw a
// Postgres invalid-input-value error and 500'd the whole listing request.
const VALID_CATEGORIES = new Set<string>(VENUE_CATEGORIES as readonly string[]);

const PUBLIC_COLUMNS = {
  id:               venues.id,
  slug:             venues.slug,
  propertyName:     venues.propertyName,
  propertyType:     venues.propertyType,
  listingType:      venues.listingType,
  city:             venues.city,
  state:            venues.state,
  price:            venues.price,
  priceUnit:        venues.priceUnit,
  minGuestCapacity: venues.minGuestCapacity,
  maxGuestCapacity: venues.maxGuestCapacity,
  coverImage:       venues.coverImage,
  images:           venues.images,
  amenities:        venues.amenities,
  description:      venues.description,
  shortDesc:        venues.shortDesc,
  verified:         venues.verified,
  featured:         venues.featured,
  cancellationPolicy: venues.cancellationPolicy,
  status:           venues.status,
  createdAt:        venues.createdAt,
};

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  // Clamp to a positive integer. A bare `Math.min(Number(x) || 12, 50)` let
  // negative values (`?limit=-5`) and fractions reach Postgres, which rejects
  // them ("LIMIT must not be negative" / invalid bigint) and returned a 500
  // for a trivially reachable URL.
  const parsedLimit = Number.parseInt(sp.get("limit") ?? "12", 10);
  const limit = Number.isFinite(parsedLimit)
    ? Math.min(Math.max(parsedLimit, 1), 50)
    : 12;
  try {
    const db = getDb();
    // Directory parity: published AND claimed. Unclaimed scrapes (ownerUid
    // NULL, typically price 0) are not bookable inventory and must not
    // appear as public listings — matches listVenues({status:"published"}).
    const conds = [eq(venues.status, "published"), isNull(venues.deletedAt), sql`${venues.ownerUid} IS NOT NULL`];
    const city = sp.get("city");
    const category = sp.get("category");
    if (city) conds.push(eq(venues.city, city.slice(0, 80)));
    if (category && VALID_CATEGORIES.has(category)) conds.push(eq(venues.propertyType, category as VenueCategory));
    const result = await db
      .select(PUBLIC_COLUMNS)
      .from(venues)
      .where(and(...conds))
      .orderBy(desc(venues.createdAt))
      .limit(limit);
    return NextResponse.json({ venues: result });
  } catch {
    return NextResponse.json({ error: "Failed to list venues" }, { status: 500 });
  }
}
