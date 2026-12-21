// app/api/venues/[id]/route.ts — Public single-venue context endpoint.
//
// SECURITY: the canonical repository lookup returns a fixed guest-safe
// projection and the same eligibility predicate as the pages, sitemap, feeds,
// search and AI tools. A private, pending, unverified or incomplete listing is
// a 404 here exactly as it is absent from every other public channel.

import { NextRequest, NextResponse } from "next/server";
import { getPublicVenueById } from "@/db/repo/venues";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  if (!id || id.length > 120) {
    return NextResponse.json(
      { error: "Invalid venue id" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  try {
    const venue = await getPublicVenueById(id);
    if (!venue) {
      return NextResponse.json(
        { error: "Venue not found" },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(
      { venue },
      {
        headers: {
          "Cache-Control": "public, s-maxage=300, stale-while-revalidate=900",
          "X-Content-Type-Options": "nosniff",
        },
      },
    );
  } catch {
    return NextResponse.json(
      { error: "Lookup failed" },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
