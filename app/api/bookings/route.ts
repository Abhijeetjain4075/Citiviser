// app/api/bookings/route.ts — Authenticated, role-scoped booking feed.
// Guest and host views intentionally use different allowlisted projections.

import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { bookings } from "@/db/schema";
import { eq, desc, and, isNull } from "drizzle-orm";
import { requireAuth } from "@/lib/auth";
import { checkRateLimit } from "@/db/repo/rateLimit";
import {
  toGuestBookingFeedItem,
  toHostBookingFeedItem,
} from "@/lib/bookingFeed";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
  Vary: "Cookie, Authorization",
};

export async function GET(req: NextRequest) {
  let caller;
  try {
    caller = await requireAuth();
  } catch {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: PRIVATE_HEADERS },
    );
  }

  let rate;
  try {
    rate = await checkRateLimit({
      key: "bookings:feed:" + caller.uid,
      max: 120,
      windowMs: 5 * 60 * 1000,
      failClosed: true,
    });
  } catch {
    return NextResponse.json(
      { error: "Booking feed is temporarily unavailable." },
      { status: 503, headers: PRIVATE_HEADERS },
    );
  }
  if (!rate.allowed) {
    const unavailable = rate.backendUnavailable === true;
    return NextResponse.json(
      {
        error: unavailable
          ? "Booking feed is temporarily unavailable."
          : "Too many booking refreshes. Please retry shortly.",
      },
      {
        status: unavailable ? 503 : 429,
        headers: {
          ...PRIVATE_HEADERS,
          "Retry-After": String(Math.max(1, Math.ceil((rate.resetAt - Date.now()) / 1000))),
        },
      },
    );
  }

  const requestedRole = req.nextUrl.searchParams.get("role");
  if (requestedRole && requestedRole !== "guest" && requestedRole !== "host") {
    return NextResponse.json(
      { error: "role must be either guest or host" },
      { status: 400, headers: PRIVATE_HEADERS },
    );
  }

  // The requested view is not an authorization claim: every query is still
  // constrained by the authenticated session UID in the database predicate.
  const role = requestedRole === "host" ? "host" : "guest";

  // The host projection contains guest contact details and payment evidence.
  // UID-scoped SQL is necessary but not sufficient: require an authoritative
  // host/admin role as an independent authorization condition.
  if (role === "host" && !caller.isHost && !caller.isAdmin) {
    return NextResponse.json(
      { error: "Host access required." },
      { status: 403, headers: PRIVATE_HEADERS },
    );
  }

  try {
    const db = getDb();

    if (role === "host") {
      // poka-yoke: only the booking's owner receives the minimum guest operations fields.
      const rows = await db
        .select({
          id: bookings.id,
          venueName: bookings.venueName,
          listingType: bookings.listingType,
          guestName: bookings.guestName,
          guestEmail: bookings.guestEmail,
          guestPhone: bookings.guestPhone,
          eventDate: bookings.eventDate,
          checkoutDate: bookings.checkoutDate,
          timeSlot: bookings.timeSlot,
          guestCount: bookings.guestCount,
          eventType: bookings.eventType,
          specialRequests: bookings.specialRequests,
          totalAmount: bookings.totalAmount,
          advanceAmount: bookings.advanceAmount,
          balanceAmount: bookings.balanceAmount,
          utr: bookings.utr,
          utrVerified: bookings.utrVerified,
          status: bookings.status,
          createdAt: bookings.createdAt,
        })
        .from(bookings)
        .where(and(eq(bookings.ownerUid, caller.uid), isNull(bookings.deletedAt)))
        .orderBy(desc(bookings.createdAt))
        .limit(100);

      return NextResponse.json(
        { bookings: rows.map(toHostBookingFeedItem) },
        { headers: PRIVATE_HEADERS },
      );
    }

    // poka-yoke: guests receive neither host contacts/payout identifiers nor document URLs.
    const rows = await db
      .select({
        id: bookings.id,
        venueName: bookings.venueName,
        venueCity: bookings.venueCity,
        venueImage: bookings.venueImage,
        listingType: bookings.listingType,
        eventDate: bookings.eventDate,
        checkoutDate: bookings.checkoutDate,
        timeSlot: bookings.timeSlot,
        totalAmount: bookings.totalAmount,
        advanceAmount: bookings.advanceAmount,
        balanceAmount: bookings.balanceAmount,
        utr: bookings.utr,
        utrVerified: bookings.utrVerified,
        status: bookings.status,
        createdAt: bookings.createdAt,
      })
      .from(bookings)
      .where(and(eq(bookings.guestUid, caller.uid), isNull(bookings.deletedAt)))
      .orderBy(desc(bookings.createdAt))
      .limit(100);

    return NextResponse.json(
      { bookings: rows.map(toGuestBookingFeedItem) },
      { headers: PRIVATE_HEADERS },
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to load bookings right now." },
      { status: 500, headers: PRIVATE_HEADERS },
    );
  }
}
