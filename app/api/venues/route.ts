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
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { VENUE_CATEGORIES } from "@/lib/utils";
import { getVenueCategoryAliasLabels, getVenueCategoryMatches } from "@/lib/venueTaxonomy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
  const rawLimit = sp.get("limit");
  const requestedLimit = rawLimit == null || rawLimit.trim() === "" ? 12 : Number(rawLimit);
  const limit = Number.isSafeInteger(requestedLimit)
    ? Math.max(1, Math.min(requestedLimit, 50))
    : 12;
  const city = sp.get("city")?.trim().slice(0, 80) ?? "";
  const category = sp.get("category")?.trim() ?? "";
  const categoryMatches = getVenueCategoryMatches(category);

  if (category && (!categoryMatches || categoryMatches.length === 0)) {
    return NextResponse.json({
      error: "Unsupported category filter.",
      category,
      supportedCategories: [...VENUE_CATEGORIES, ...getVenueCategoryAliasLabels()],
    }, { status: 400 });
  }

  try {
    const db = getDb();
    // Directory parity: published AND claimed. Unclaimed scrapes (ownerUid
    // NULL, typically price 0) are not bookable inventory and must not
    // appear as public listings — matches listVenues({status:"published"}).
    const conds = [eq(venues.status, "published"), isNull(venues.deletedAt), sql`${venues.ownerUid} IS NOT NULL`];
    if (city) conds.push(eq(venues.city, city));
    if (categoryMatches && categoryMatches.length === 1) {
      conds.push(eq(venues.propertyType, categoryMatches[0] as typeof venues.$inferSelect.propertyType));
    } else if (categoryMatches && categoryMatches.length > 1) {
      conds.push(inArray(
        venues.propertyType,
        [...categoryMatches] as Array<typeof venues.$inferSelect.propertyType>,
      ));
    }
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
