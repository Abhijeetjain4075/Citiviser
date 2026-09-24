// app/api/booking-context/route.ts
//
// Returns the venue + lead data needed by the /booking/[venueId]
// page to render the UTR submission flow. Replaces the previous
// Firestore getDoc(venue, lead) calls.
//
// Auth: the caller must own the lead (lead.guestUid === caller.uid).
// This prevents IDOR (Insecure Direct Object Reference) where one
// guest could view another guest's quote by guessing the leadId.

import { NextRequest, NextResponse } from "next/server";
import { getVenueById } from "@/db/repo/venues";
import { getLeadById } from "@/db/repo/bookings";
import { requireAuth } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  let caller;
  try { caller = await requireAuth(); } catch { return NextResponse.json({ error: "Unauthorized" }, { status: 401 }); }

  const sp = req.nextUrl.searchParams;
  const venueId = sp.get("venueId");
  const leadId  = sp.get("leadId");
  if (!venueId || !leadId) {
    return NextResponse.json({ error: "venueId and leadId required" }, { status: 400 });
  }

  const [venue, lead] = await Promise.all([
    getVenueById(venueId),
    getLeadById(leadId),
  ]);
  if (!venue || !lead) {
    return NextResponse.json({ error: "Data not found. The quote may have expired." }, { status: 404 });
  }

  // IDOR firewall: only the lead's owner (or admin) can read it.
  if ((lead as any).guestUid !== caller.uid && caller.role !== "admin") {
    return NextResponse.json({ error: "Unauthorized. You do not have permission to view this quote." }, { status: 403 });
  }

  // Payout-PII gate: host contact/UPI is revealed only after a quote exists.
  // Prevents harvesting host phone/UPI from own `new` leads before quoting.
  const leadStatus = (lead as any).status;
  const quotedAmount = Number((lead as any).hostQuoteAmount ?? 0);
  if (caller.role !== "admin" && (leadStatus !== "quoted" || !(quotedAmount > 0))) {
    return NextResponse.json({ error: "Quote not ready. The host has not quoted yet." }, { status: 403 });
  }

  // Project venue to payment-step fields only (no owner PII beyond UPI needed for checkout).
  const safeVenue = {
    id: (venue as any).id,
    slug: (venue as any).slug ?? null,
    propertyName: (venue as any).propertyName,
    city: (venue as any).city,
    price: (venue as any).price,
    hostUpiId: (venue as any).hostUpiId,
    coverImage: (venue as any).coverImage ?? null,
  };
  return NextResponse.json({ venue: safeVenue, lead });
}
