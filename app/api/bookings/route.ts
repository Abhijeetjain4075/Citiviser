// app/api/bookings/route.ts — Authenticated bookings feed for guest/host dashboards
//
// Replaces the legacy Firestore onSnapshot bookings listeners. The caller's
// identity comes from the verified session; ?role=guest returns bookings
// where the caller is the guest, ?role=host where the caller owns the venue.

import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { bookings } from "@/db/schema";
import { eq, desc, and, isNull, or } from "drizzle-orm";
import { requireAuth } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  let caller;
  try {
    caller = await requireAuth();
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const role = req.nextUrl.searchParams.get("role") === "host" ? "host" : "guest";
  const db = getDb();

  const rows = await db
    .select()
    .from(bookings)
    .where(
      and(
        role === "host" ? eq(bookings.ownerUid, caller.uid) : eq(bookings.guestUid, caller.uid),
        isNull(bookings.deletedAt)
      )
    )
    .orderBy(desc(bookings.createdAt))
    .limit(100);

  return NextResponse.json({ bookings: rows });
}
