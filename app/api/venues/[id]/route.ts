// app/api/venues/[id]/route.ts — Public single-venue context endpoint.
//
// SECURITY: explicit column projection. The list endpoint historically
// returned full Drizzle rows (ownerEmail, ownerPhone, hostUpiId, ownerUid)
// — this endpoint must never leak host contact or payment details. Only
// public, guest-safe fields are returned.

import { NextRequest, NextResponse } from "next/server";
import { getPublicVenueById } from "@/db/repo/venues";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";



export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const { id } = await ctx.params;
  if (!id || id.length > 120) {
    return NextResponse.json({ error: "Invalid venue id" }, { status: 400 });
  }
  try {
    const venue = await getPublicVenueById(id);
    if (!venue) {
      return NextResponse.json({ error: "Venue not found" }, { status: 404 });
    }
    return NextResponse.json({ venue });
  } catch {
    return NextResponse.json({ error: "Lookup failed" }, { status: 500 });
  }
}
