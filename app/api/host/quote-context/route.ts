import { NextRequest, NextResponse } from "next/server";
import { getLeadById } from "@/db/repo/bookings";
import { getVenueById } from "@/db/repo/venues";
import { requireAuth } from "@/lib/auth";
import { checkRateLimit, getClientIP } from "@/lib/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE_HEADERS = { "Cache-Control": "private, no-store, max-age=0" } as const;

function jsonError(message: string, status: number, retryAfter?: number) {
  return NextResponse.json({ error: message }, {
    status,
    headers: {
      ...PRIVATE_HEADERS,
      ...(retryAfter ? { "Retry-After": String(Math.max(1, retryAfter)) } : {}),
    },
  });
}

export async function GET(req: NextRequest) {
  let caller;
  try {
    caller = await requireAuth();
  } catch {
    return jsonError("Sign in to access this inquiry.", 401);
  }

  const leadId = req.nextUrl.searchParams.get("leadId")?.trim() ?? "";
  if (!leadId || leadId.length > 120) {
    return jsonError("A valid inquiry ID is required.", 400);
  }

  let userLimit;
  let ipLimit;
  try {
    [userLimit, ipLimit] = await Promise.all([
      checkRateLimit({
        key: `host-quote-context:user:${caller.uid}`,
        max: 120,
        windowMs: 60 * 1000,
        failClosed: true,
      }),
      checkRateLimit({
        key: `host-quote-context:ip:${getClientIP(req)}`,
        max: 240,
        windowMs: 60 * 1000,
        failClosed: true,
      }),
    ]);
  } catch {
    return jsonError("Quote workspace is temporarily unavailable.", 503);
  }

  const denied = !userLimit.allowed ? userLimit : !ipLimit.allowed ? ipLimit : null;
  if (denied) {
    return jsonError(
      denied.backendUnavailable ? "Quote workspace is temporarily unavailable." : "Too many inquiry lookups. Please retry shortly.",
      denied.backendUnavailable ? 503 : 429,
      Math.ceil((denied.resetAt - Date.now()) / 1000),
    );
  }

  try {
    const lead = await getLeadById(leadId);
    if (!lead || lead.deletedAt) {
      return jsonError("Inquiry not found.", 404);
    }

    const venue = await getVenueById(lead.venueId);
    // No claim-intent reads: guest inquiry content is returned only to the
    // verified owner of a currently published listing. Legacy claim review is
    // a separate request and never exposes a pre-existing guest inquiry.
    if (!venue || venue.deletedAt || venue.status !== "published" || venue.ownerUid !== caller.uid) {
      return jsonError("Inquiry not found.", 404);
    }

    return NextResponse.json({
      lead: {
        id: lead.id,
        venueId: lead.venueId,
        guestName: lead.guestName,
        guestEmail: lead.guestEmail,
        guestPhone: lead.guestPhone,
        dateMode: lead.dateMode,
        eventDate: lead.eventDate,
        stayCheckIn: lead.stayCheckIn ?? null,
        stayCheckOut: lead.stayCheckOut ?? null,
        stayNights: lead.stayNights ?? null,
        guestCount: lead.guestCount,
        eventType: lead.eventType,
        message: lead.message,
        status: lead.status,
        expiresAt: lead.expiresAt,
        hostQuote: lead.hostQuote,
        hostQuoteAmount: lead.hostQuoteAmount,
        quoteUnit: lead.quoteUnit ?? null,
        quoteNights: lead.quoteNights ?? null,
        quoteNightlyRate: lead.quoteNightlyRate ?? null,
        quoteFees: lead.quoteFees ?? null,
        quoteTaxesIncluded: lead.quoteTaxesIncluded ?? false,
        quoteTaxesNote: lead.quoteTaxesNote ?? null,
        timeSlot: lead.timeSlot,
      },
      venue: {
        id: venue.id,
        propertyName: venue.propertyName,
        city: venue.city,
        status: venue.status,
        listingType: venue.listingType ?? null,
        priceUnit: venue.priceUnit ?? null,
      },
    }, { headers: PRIVATE_HEADERS });
  } catch (error) {
    console.error("[quote-context] lookup failed:", error instanceof Error ? error.name : "UnknownError");
    return jsonError("Quote workspace is temporarily unavailable.", 503);
  }
}
