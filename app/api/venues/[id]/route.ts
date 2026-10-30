// app/api/venues/[id]/route.ts — Public single-venue context endpoint.
//
// SECURITY: explicit column projection. The list endpoint historically
// returned full Drizzle rows (ownerEmail, ownerPhone, hostUpiId, ownerUid)
// — this endpoint must never leak host contact or payment details. Only
// public, guest-safe fields are returned.

import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { venues } from "@/db/schema";
import { eq, isNull, and, or, sql } from "drizzle-orm";
import { isVenueClaimable } from "@/lib/venueClaim";
import { isVenuePubliclyBookable } from "@/lib/venuePublication";
import { checkRateLimit, getClientIP } from "@/lib/rateLimit";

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
  priceUnit:      venues.priceUnit,
  minGuestCapacity: venues.minGuestCapacity,
  maxGuestCapacity: venues.maxGuestCapacity,
  coverImage:     venues.coverImage,
  images:         venues.images,
  amenities:      venues.amenities,
  description:    venues.description,
  status:         venues.status,
  verified:       venues.verified,
};

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const limitResult = await checkRateLimit({
    key: `public-venues:detail:${getClientIP(req)}`,
    max: 120,
    windowMs: 60 * 1000,
    failClosed: true,
  });
  if (!limitResult.allowed) {
    const unavailable = limitResult.backendUnavailable === true;
    return NextResponse.json({
      error: unavailable ? "Venue lookup is temporarily unavailable." : "Too many venue lookup requests.",
    }, {
      status: unavailable ? 503 : 429,
      headers: {
        "Cache-Control": "no-store, max-age=0",
        "Retry-After": String(Math.max(1, Math.ceil((limitResult.resetAt - Date.now()) / 1000))),
      },
    });
  }

  const { id } = await ctx.params;
  if (!id || id.length > 120) {
    return NextResponse.json({ error: "Invalid venue id" }, { status: 400 });
  }
  try {
    const db = getDb();
    const rows = await db
      .select({
        ...PUBLIC_COLUMNS,
        // These columns are used only to compute a boolean; they are removed
        // before serialization so internal ownership/deletion state stays private.
        ownerUid: venues.ownerUid,
        deletedAt: venues.deletedAt,
      })
      .from(venues)
      .where(and(
        eq(venues.id, id),
        or(eq(venues.status, "published"), eq(venues.status, "unclaimed")),
        isNull(venues.deletedAt),
      ))
      .limit(1);
    const row = rows[0];
    if (!row) {
      return NextResponse.json({ error: "Venue not found" }, { status: 404, headers: { "Cache-Control": "no-store, max-age=0" } });
    }
    const claimable = isVenueClaimable(row);
    const bookable = isVenuePubliclyBookable(row);
    if (!claimable && !bookable) {
      return NextResponse.json({ error: "Venue not found" }, { status: 404, headers: { "Cache-Control": "no-store, max-age=0" } });
    }
    const { ownerUid: _ownerUid, deletedAt: _deletedAt, ...publicVenue } = row;
    return NextResponse.json({ venue: { ...publicVenue, claimable } }, { headers: { "Cache-Control": "private, no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "Lookup failed" }, { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } });
  }
}
