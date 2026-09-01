// app/api/host/quote-context/route.ts — Host quote workspace data
//
// Returns the lead + its venue for /host/quote/[leadId]. Replaces the legacy
// Firestore getDoc(lead)+getDoc(venue) pair. SECURITY: only the venue owner
// (verified session) may read a lead through this endpoint.

import { NextRequest, NextResponse } from "next/server";
import { getLeadById } from "@/db/repo/bookings";
import { getVenueById } from "@/db/repo/venues";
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

  const leadId = req.nextUrl.searchParams.get("leadId");
  if (!leadId || leadId.length > 120) {
    return NextResponse.json({ error: "leadId required" }, { status: 400 });
  }

  const lead = await getLeadById(leadId);
  if (!lead || lead.deletedAt) {
    return NextResponse.json({ error: "Inquiry not found." }, { status: 404 });
  }

  // IDOR firewall: the lead must belong to a venue owned by the caller.
  const venue = await getVenueById(lead.venueId);
  if (!venue || venue.ownerUid !== caller.uid) {
    return NextResponse.json({ error: "Unauthorized. This inquiry is not for your venue." }, { status: 403 });
  }

  return NextResponse.json({ lead, venue });
}
