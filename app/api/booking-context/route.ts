import { NextRequest, NextResponse } from "next/server";
import { getVenueById } from "@/db/repo/venues";
import { getLeadById } from "@/db/repo/bookings";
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

  const venueId = req.nextUrl.searchParams.get("venueId");
  const leadId = req.nextUrl.searchParams.get("leadId");
  if (!venueId || !leadId || venueId.length > 120 || leadId.length > 120) {
    return NextResponse.json({ error: "A valid venueId and leadId are required." }, { status: 400 });
  }

  try {
    const [venue, lead] = await Promise.all([getVenueById(venueId), getLeadById(leadId)]);
    if (!venue || !lead || lead.venueId !== venueId) {
      return NextResponse.json({ error: "Data not found. The quote may have expired." }, { status: 404 });
    }

    // Checkout context is guest-only; an admin role does not need the guest's
    // payment page or payout details.
    if (lead.guestUid !== caller.uid) {
      return NextResponse.json({ error: "Unauthorized. You do not own this quote." }, { status: 403 });
    }

    if (lead.status !== "quoted" || !(Number(lead.hostQuoteAmount) > 0)) {
      return NextResponse.json({ error: "The host quote is not available for payment." }, { status: 409 });
    }
    const expiryMs = lead.expiresAt ? new Date(lead.expiresAt).getTime() : Number.NaN;
    if (!Number.isFinite(expiryMs) || Date.now() > expiryMs) {
      return NextResponse.json({ error: "This quote has expired. Please submit a new request." }, { status: 410 });
    }

    if (venue.deletedAt || venue.status !== "published" || !venue.ownerUid || !venue.hostUpiId) {
      return NextResponse.json({ error: "This venue cannot accept payments while it is unpublished or inactive." }, { status: 409 });
    }

    const safeVenue = {
      id: venue.id,
      slug: venue.slug ?? null,
      propertyName: venue.propertyName,
      city: venue.city,
      price: venue.price,
      priceUnit: venue.priceUnit ?? null,
      listingType: venue.listingType ?? null,
      hostUpiId: venue.hostUpiId,
      ownerName: venue.ownerName ?? null,
      coverImage: venue.coverImage ?? null,
    };
    const safeLead = {
      id: lead.id,
      status: lead.status,
      dateMode: lead.dateMode,
      eventDate: lead.eventDate,
      stayCheckIn: lead.stayCheckIn ?? null,
      stayCheckOut: lead.stayCheckOut ?? null,
      stayNights: lead.stayNights ?? null,
      timeSlot: lead.timeSlot ?? null,
      guestCount: lead.guestCount,
      eventType: lead.eventType,
      hostQuoteAmount: lead.hostQuoteAmount,
      quoteUnit: lead.quoteUnit ?? null,
      quoteNights: lead.quoteNights ?? null,
      quoteNightlyRate: lead.quoteNightlyRate ?? null,
      quoteFees: lead.quoteFees ?? null,
      quoteTaxesIncluded: lead.quoteTaxesIncluded ?? false,
      quoteTaxesNote: lead.quoteTaxesNote ?? null,
      message: lead.message ?? null,
      expiresAt: lead.expiresAt,
    };

    return NextResponse.json({ venue: safeVenue, lead: safeLead }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return NextResponse.json({ error: "Could not load the quote right now." }, { status: 500 });
  }
}
