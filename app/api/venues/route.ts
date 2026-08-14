// app/api/venues/route.ts
//
// Public venues API. Returns the list of published venues with
// optional ?city, ?category, ?limit filters. The previous
// PersonalizedFeed component used Firestore onSnapshot; this
// REST endpoint replaces that with a Postgres query via Drizzle.

import { NextRequest, NextResponse } from "next/server";
import { listVenues } from "@/db/repo/venues";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const limit = Math.min(Number(sp.get("limit") ?? 12), 50);
  try {
    const result = await listVenues({
      status:   "published" as const,
      city:     sp.get("city")     ?? undefined,
      propertyType: sp.get("category") ?? undefined,
      limit,
    });
    return NextResponse.json({ venues: result });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message ?? String(err), cause: err.cause?.message ?? "", code: err.code },
      { status: 500 }
    );
  }
}
