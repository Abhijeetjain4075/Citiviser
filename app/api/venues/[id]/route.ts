// app/api/venues/[id]/route.ts — Public single-venue context endpoint.
//
// SECURITY: explicit column projection. The list endpoint historically
// returned full Drizzle rows (ownerEmail, ownerPhone, hostUpiId, ownerUid)
// — this endpoint must never leak host contact or payment details. Only
// public, guest-safe fields are returned.

import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { venues } from "@/db/schema";
import { eq, isNull, and, sql } from "drizzle-orm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PUBLIC_COLUMNS = {
  id:             venues.id,
  slug:           venues.slug,
  propertyName:   venues.propertyName,
  propertyType:   venues.propertyType,
  listingType:    venues.listingType,
  city:           venues.city,
  state:          venues.state,
  price:          venues.price,
  minGuestCapacity: venues.minGuestCapacity,
  maxGuestCapacity: venues.maxGuestCapacity,
  coverImage:     venues.coverImage,
  images:         venues.images,
  amenities:      venues.amenities,
  description:    venues.description,
  status:         venues.status,
};

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const { id } = await ctx.params;
  if (!id || id.length > 120) {
    return NextResponse.json({ error: "Invalid venue id" }, { status: 400 });
  }
  try {
    const db = getDb();
    const rows = await db
      .select(PUBLIC_COLUMNS)
      .from(venues)
      .where(and(
        eq(venues.id, id),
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
        sql`${venues.ownerUid} IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.users AS listing_owner
          WHERE listing_owner.id = ${venues.ownerUid}
            AND listing_owner.supabase_uid = listing_owner.id
            AND listing_owner.is_host = TRUE
            AND listing_owner.role IN ('host', 'admin')
            AND listing_owner.deleted_at IS NULL
        )`,
        isNull(venues.deletedAt),
      ))
      .limit(1);
    const venue = rows[0];
    if (!venue) {
      return NextResponse.json({ error: "Venue not found" }, { status: 404 });
    }
    return NextResponse.json({ venue });
  } catch {
    return NextResponse.json({ error: "Lookup failed" }, { status: 500 });
  }
}
