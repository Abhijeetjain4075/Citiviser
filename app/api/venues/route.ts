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
  const limit = Math.min(Number(sp.get("limit") ?? 12) || 12, 50);
  try {
    const db = getDb();
    // Directory parity: published AND claimed. Unclaimed scrapes (ownerUid
    // NULL, typically price 0) are not bookable inventory and must not
    // appear as public listings — matches listVenues({status:"published"}).
    const conds = [
      eq(venues.status, "published"),
      eq(venues.verified, true),
      sql`${venues.price} >= 500
        AND ${venues.priceUnit} IS NOT NULL
        AND BTRIM(${venues.priceUnit}) <> ''
        AND (
          (${venues.listingType} = 'Venue' AND ${venues.priceUnit} IN ('per_event', 'per_day', 'per_hour', 'per_person'))
          OR
          (${venues.listingType} = 'Stay' AND ${venues.priceUnit} IN ('per_night', 'per_month'))
        )`,
      isNull(venues.deletedAt),
      sql`${venues.ownerUid} IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.users AS listing_owner
        WHERE listing_owner.id = ${venues.ownerUid}
          AND listing_owner.supabase_uid = listing_owner.id
          AND listing_owner.is_host = TRUE
          AND listing_owner.role IN ('host', 'admin')
          AND listing_owner.deleted_at IS NULL
      )`,
    ];
    const city = sp.get("city");
    const category = sp.get("category");
    if (city) conds.push(eq(venues.city, city.slice(0, 80)));
    if (category && VALID_CATEGORIES.has(category)) conds.push(eq(venues.propertyType, category as any));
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
