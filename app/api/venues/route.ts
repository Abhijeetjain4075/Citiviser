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
import { checkRateLimit, getClientIP } from "@/lib/rateLimit";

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
  const limitResult = await checkRateLimit({
    key: `public-venues:list:${getClientIP(req)}`,
    max: 60,
    windowMs: 60 * 1000,
    failClosed: true,
  });
  if (!limitResult.allowed) {
    const unavailable = limitResult.backendUnavailable === true;
    return NextResponse.json({
      error: unavailable ? "Venue catalogue is temporarily unavailable." : "Too many catalogue requests.",
    }, {
      status: unavailable ? 503 : 429,
      headers: {
        "Cache-Control": "no-store, max-age=0",
        "Retry-After": String(Math.max(1, Math.ceil((limitResult.resetAt - Date.now()) / 1000))),
      },
    });
  }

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
    // Public bookable inventory requires published status, a real owner and
    // an administrator-recorded host-authority review. It is not a property
    // condition, price, amenity or availability certificate.
    const conds = [
      eq(venues.status, "published"),
      isNull(venues.deletedAt),
      sql`${venues.ownerUid} IS NOT NULL`,
      eq(venues.verified, true),
    ];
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
    return NextResponse.json({ venues: result }, { headers: { "Cache-Control": "private, no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "Failed to list venues" }, { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } });
  }
}
