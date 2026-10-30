// app/api/host/quote-context/route.ts — Minimal host quote workspace projection.
// This endpoint never returns guest contact details or private host profile data.

import { NextRequest, NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { leads, venues } from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { checkRateLimit } from "@/db/repo/rateLimit";
import { isVenuePubliclyBookable } from "@/lib/venuePublication";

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
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: PRIVATE_HEADERS });
  }
  if (!caller.isHost && !caller.isAdmin) {
    return NextResponse.json({ error: "Host access required." }, { status: 403, headers: PRIVATE_HEADERS });
  }

  let rate;
  try {
    rate = await checkRateLimit({
      key: "host:quote-context:" + caller.uid,
      max: 60,
      windowMs: 5 * 60 * 1000,
      failClosed: true,
    });
  } catch {
    return NextResponse.json(
      { error: "Quote context is temporarily unavailable." },
      { status: 503, headers: PRIVATE_HEADERS },
    );
  }
  if (!rate.allowed) {
    const unavailable = rate.backendUnavailable === true;
    return NextResponse.json(
      {
        error: unavailable
          ? "Quote context is temporarily unavailable."
          : "Too many quote-context requests. Please retry shortly.",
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

  const leadId = req.nextUrl.searchParams.get("leadId");
  if (!leadId || leadId.length > 120) {
    return NextResponse.json({ error: "A valid leadId is required." }, { status: 400, headers: PRIVATE_HEADERS });
  }

  try {
    const db = getDb();
    // poka-yoke: query only quote-workspace fields; do not materialize PII/identity fields.
    const leadRows = await db
      .select({
        id: leads.id,
        venueId: leads.venueId,
        ownerUid: leads.ownerUid,
        guestUid: leads.guestUid,
        deletedAt: leads.deletedAt,
        status: leads.status,
        expiresAt: leads.expiresAt,
        createdAt: leads.createdAt,
        eventDate: leads.eventDate,
        checkoutDate: leads.checkoutDate,
        timeSlot: leads.timeSlot,
        guestCount: leads.guestCount,
        eventType: leads.eventType,
        message: leads.message,
      })
      .from(leads)
      .where(and(
        eq(leads.id, leadId),
        eq(leads.ownerUid, caller.uid),
        isNull(leads.deletedAt),
      ))
      .limit(1);
    const lead = leadRows[0];
    if (!lead || lead.deletedAt) {
      return NextResponse.json({ error: "Inquiry not found." }, { status: 404, headers: PRIVATE_HEADERS });
    }

    const venueRows = await db
      .select({
        id: venues.id,
        propertyName: venues.propertyName,
        slug: venues.slug,
        listingType: venues.listingType,
        city: venues.city,
        coverImage: venues.coverImage,
        ownerUid: venues.ownerUid,
        status: venues.status,
        verified: venues.verified,
        deletedAt: venues.deletedAt,
      })
      .from(venues)
      .where(and(
        eq(venues.id, lead.venueId),
        eq(venues.ownerUid, caller.uid),
        eq(venues.status, "published"),
        eq(venues.verified, true),
        isNull(venues.deletedAt),
      ))
      .limit(1);
    const venue = venueRows[0];
    if (!venue || venue.deletedAt) {
      return NextResponse.json({ error: "This listing is unavailable." }, { status: 404, headers: PRIVATE_HEADERS });
    }

    // The database predicates above scope both records to the authenticated
    // host. Keep this assertion as defence in depth if query construction is
    // ever refactored; never reveal whether another host's lead ID exists.
    if (!isVenuePubliclyBookable(venue) || venue.ownerUid !== caller.uid || lead.ownerUid !== caller.uid) {
      return NextResponse.json({ error: "Inquiry not found." }, {
        status: 404,
        headers: PRIVATE_HEADERS,
      });
    }
    if (!lead.guestUid) {
      return NextResponse.json(
        { error: "This legacy inquiry has no verified guest account. Ask the guest to sign in and submit a new inquiry." },
        { status: 410, headers: PRIVATE_HEADERS },
      );
    }

    // The quote form uses only these operational fields. Guest name, phone,
    // email, UID, owner identity, UPI and KYC/document URLs are not returned.
    const initialExpiry = lead.expiresAt ?? new Date(lead.createdAt.getTime() + 24 * 60 * 60 * 1000);
    return NextResponse.json({
      lead: {
        id: lead.id,
        status: lead.status,
        expiresAt: initialExpiry,
        eventDate: lead.eventDate,
        checkoutDate: lead.checkoutDate,
        timeSlot: lead.timeSlot,
        guestCount: lead.guestCount,
        eventType: lead.eventType,
        message: lead.message,
      },
      venue: {
        id: venue.id,
        propertyName: venue.propertyName,
        slug: venue.slug,
        listingType: venue.listingType === "Stay" ? "Stay" : "Venue",
        city: venue.city,
        coverImage: venue.coverImage,
      },
    }, { headers: PRIVATE_HEADERS });
  } catch {
    return NextResponse.json(
      { error: "Could not load the quote context right now." },
      { status: 500, headers: PRIVATE_HEADERS },
    );
  }
}
