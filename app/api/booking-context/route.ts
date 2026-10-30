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

  let rate;
  try {
    rate = await checkRateLimit({
      key: `booking:payment-context:${caller.uid}`,
      max: 60,
      windowMs: 5 * 60 * 1000,
      failClosed: true,
    });
  } catch {
    return NextResponse.json(
      { error: "Payment context is temporarily unavailable." },
      { status: 503, headers: PRIVATE_HEADERS },
    );
  }
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: rate.backendUnavailable
          ? "Payment context is temporarily unavailable."
          : "Too many payment-context requests. Please retry shortly.",
      },
      {
        status: rate.backendUnavailable ? 503 : 429,
        headers: {
          ...PRIVATE_HEADERS,
          "Retry-After": String(Math.max(1, Math.ceil((rate.resetAt - Date.now()) / 1000))),
        },
      },
    );
  }

  const venueId = req.nextUrl.searchParams.get("venueId");
  const leadId = req.nextUrl.searchParams.get("leadId");
  if (!venueId || !leadId || venueId.length > 120 || leadId.length > 120) {
    return NextResponse.json({ error: "A valid venueId and leadId are required." }, {
      status: 400,
      headers: PRIVATE_HEADERS,
    });
  }

  try {
    const db = getDb();
    // poka-yoke: authorize the guest and venue in SQL before loading payment
    // context. A guessed lead ID owned by another user is indistinguishable
    // from a missing record, and private guest/host columns are never selected.
    const rows = await db
      .select({
        lead: {
          id: leads.id,
          venueId: leads.venueId,
          ownerUid: leads.ownerUid,
          guestUid: leads.guestUid,
          status: leads.status,
          hostQuoteAmount: leads.hostQuoteAmount,
          expiresAt: leads.expiresAt,
          eventDate: leads.eventDate,
          checkoutDate: leads.checkoutDate,
          timeSlot: leads.timeSlot,
          guestCount: leads.guestCount,
          eventType: leads.eventType,
          message: leads.message,
        },
        venue: {
          id: venues.id,
          slug: venues.slug,
          propertyName: venues.propertyName,
          city: venues.city,
          price: venues.price,
          priceUnit: venues.priceUnit,
          hostUpiId: venues.hostUpiId,
          ownerUid: venues.ownerUid,
          status: venues.status,
          verified: venues.verified,
          deletedAt: venues.deletedAt,
          listingType: venues.listingType,
          ownerName: venues.ownerName,
          coverImage: venues.coverImage,
        },
      })
      .from(leads)
      .innerJoin(venues, eq(leads.venueId, venues.id))
      .where(and(
        eq(leads.id, leadId),
        eq(leads.venueId, venueId),
        eq(leads.guestUid, caller.uid),
        isNull(leads.deletedAt),
        isNull(venues.deletedAt),
        eq(venues.verified, true),
      ))
      .limit(1);

    const context = rows[0];
    if (!context) {
      return NextResponse.json({ error: "Data not found. The quote may have expired." }, {
        status: 404,
        headers: PRIVATE_HEADERS,
      });
    }

    const { lead, venue } = context;
    if (!venue.ownerUid || !lead.ownerUid || venue.ownerUid !== lead.ownerUid) {
      return NextResponse.json(
        { error: "The listing's ownership changed after this inquiry. Please submit a new request." },
        { status: 409, headers: PRIVATE_HEADERS },
      );
    }

    if (lead.status !== "quoted" || !(Number(lead.hostQuoteAmount) > 0)) {
      return NextResponse.json({ error: "The host quote is not available for payment." }, {
        status: 409,
        headers: PRIVATE_HEADERS,
      });
    }

    const expiryMs = lead.expiresAt ? new Date(lead.expiresAt).getTime() : Number.NaN;
    if (!Number.isFinite(expiryMs) || Date.now() > expiryMs) {
      return NextResponse.json({ error: "This quote has expired. Please submit a new request." }, {
        status: 410,
        headers: PRIVATE_HEADERS,
      });
    }

    if (!isVenuePubliclyBookable(venue) || !venue.hostUpiId) {
      return NextResponse.json({ error: "This venue cannot accept payments until its host-authority review is current." }, {
        status: 409,
        headers: PRIVATE_HEADERS,
      });
    }

    return NextResponse.json({
      venue: {
        id: venue.id,
        slug: venue.slug ?? null,
        propertyName: venue.propertyName,
        city: venue.city,
        price: venue.price,
        priceUnit: venue.priceUnit,
        hostUpiId: venue.hostUpiId,
        ownerName: venue.ownerName ?? null,
        coverImage: venue.coverImage ?? null,
        listingType: venue.listingType === "Stay" ? "Stay" : "Venue",
      },
      lead: {
        id: lead.id,
        status: lead.status,
        eventDate: lead.eventDate,
        checkoutDate: lead.checkoutDate ?? null,
        timeSlot: lead.timeSlot ?? null,
        guestCount: lead.guestCount,
        eventType: lead.eventType,
        hostQuoteAmount: lead.hostQuoteAmount,
        message: lead.message ?? null,
        expiresAt: lead.expiresAt,
      },
    }, { headers: PRIVATE_HEADERS });
  } catch {
    return NextResponse.json({ error: "Could not load the quote right now." }, {
      status: 500,
      headers: PRIVATE_HEADERS,
    });
  }
}
