import { NextRequest, NextResponse } from "next/server";
import { getVenueById } from "@/db/repo/venues";
import { getLeadById } from "@/db/repo/bookings";
import { requireAuth } from "@/lib/auth";
import { checkRateLimit } from "@/db/repo/rateLimit";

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
      key: "booking:payment-context:" + caller.uid,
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
      { error: "Too many payment-context requests. Please retry shortly." },
      {
        status: 429,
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
    return NextResponse.json({ error: "A valid venueId and leadId are required." }, { status: 400, headers: PRIVATE_HEADERS });
  }

  try {
    const [venue, lead] = await Promise.all([getVenueById(venueId), getLeadById(leadId)]);
    if (!venue || !lead || lead.venueId !== venueId) {
      return NextResponse.json({ error: "Data not found. The quote may have expired." }, { status: 404, headers: PRIVATE_HEADERS });
    }

    // Checkout context is guest-only; an admin role does not need the guest's
    // payment page or payout details.
    if (lead.guestUid !== caller.uid) {
      return NextResponse.json({ error: "Unauthorized. You do not own this quote." }, { status: 403, headers: PRIVATE_HEADERS });
    }
    if (!venue.ownerUid || !lead.ownerUid || venue.ownerUid !== lead.ownerUid) {
      return NextResponse.json(
        { error: "The listing's ownership changed after this inquiry. Please submit a new request." },
        { status: 409, headers: PRIVATE_HEADERS },
      );
    }

    if (lead.status !== "quoted" || !(Number(lead.hostQuoteAmount) > 0)) {
      return NextResponse.json({ error: "The host quote is not available for payment." }, { status: 409, headers: PRIVATE_HEADERS });
    }
    const expiryMs = lead.expiresAt ? new Date(lead.expiresAt).getTime() : Number.NaN;
    if (!Number.isFinite(expiryMs) || Date.now() > expiryMs) {
      return NextResponse.json({ error: "This quote has expired. Please submit a new request." }, { status: 410, headers: PRIVATE_HEADERS });
    }

    if (venue.deletedAt || venue.status !== "published" || !venue.ownerUid || !venue.hostUpiId) {
      return NextResponse.json({ error: "This venue cannot accept payments while it is unpublished or inactive." }, { status: 409, headers: PRIVATE_HEADERS });
    }

    const safeVenue = {
      id: venue.id,
      slug: venue.slug ?? null,
      propertyName: venue.propertyName,
      city: venue.city,
      price: venue.price,
      hostUpiId: venue.hostUpiId,
      ownerName: venue.ownerName ?? null,
      coverImage: venue.coverImage ?? null,
      listingType: venue.listingType === "Stay" ? "Stay" : "Venue",
    };
    const safeLead = {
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
    };

    return NextResponse.json({ venue: safeVenue, lead: safeLead }, {
      headers: PRIVATE_HEADERS,
    });
  } catch {
    return NextResponse.json({ error: "Could not load the quote right now." }, { status: 500, headers: PRIVATE_HEADERS });
  }
}
