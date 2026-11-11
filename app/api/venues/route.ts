// app/api/venues/route.ts
//
// Public venues API. Returns the list of published venues with
// optional ?city, ?category, ?limit filters. Postgres-backed via Drizzle.
// SECURITY: explicit public column projection — the list endpoint must
// never leak host contact/payment rows (ownerEmail, ownerPhone, hostUpiId,
// ownerUid, seo internals). Mirrors the [id] route's projection.

import { NextRequest, NextResponse } from "next/server";
import { listPublicVenues } from "@/db/repo/venues";
import { VENUE_CATEGORIES } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Enum-aligned category filter: an invalid ?category previously threw a
// Postgres invalid-input-value error and 500'd the whole listing request.
const VALID_CATEGORIES = new Set<string>(VENUE_CATEGORIES as readonly string[]);



export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const limit = Math.min(Number(sp.get("limit") ?? 12) || 12, 50);
  try {
    const city = sp.get("city");
    const category = sp.get("category");
    const result = await listPublicVenues({
      city: city ? city.slice(0, 80) : undefined,
      propertyType: category && VALID_CATEGORIES.has(category) ? category : undefined,
      limit,
    });
    return NextResponse.json({ venues: result });
  } catch {
    return NextResponse.json({ error: "Failed to list venues" }, { status: 500 });
  }
}
