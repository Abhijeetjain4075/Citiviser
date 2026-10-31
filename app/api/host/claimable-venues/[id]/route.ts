import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { bookings, leads, venues } from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { checkRateLimit, getClientIP } from "@/lib/rateLimit";
import { isVenueClaimable } from "@/lib/venueClaim";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE_HEADERS = { "Cache-Control": "private, no-store, max-age=0" } as const;
const ACTIVE_BOOKING_STATUSES = ["slot_locked", "utr_submitted", "confirmed"] as const;
const ACTIVE_LEAD_STATUSES = ["new", "pinged", "quoted", "pending_utr", "accepted", "paid"] as const;

function jsonError(message: string, status: number, retryAfter?: number) {
  return NextResponse.json({ error: message }, {
    status,
    headers: {
      ...PRIVATE_HEADERS,
      ...(retryAfter ? { "Retry-After": String(Math.max(1, retryAfter)) } : {}),
    },
  });
}

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  let caller;
  try {
    caller = await requireAuth();
  } catch {
    return jsonError("Sign in to continue a venue claim request.", 401);
  }

  if (!caller.email || !caller.emailVerified) {
    return jsonError("Verify your email address before viewing claim details.", 403);
  }

  const { id } = await ctx.params;
  if (!id || id.length > 120) return jsonError("Invalid venue ID.", 400);

  let userLimit;
  let ipLimit;
  try {
    [userLimit, ipLimit] = await Promise.all([
      checkRateLimit({
        key: `host-claim-detail:user:${caller.uid}`,
        max: 30,
        windowMs: 60 * 1000,
        failClosed: true,
      }),
      checkRateLimit({
        key: `host-claim-detail:ip:${getClientIP(req)}`,
        max: 60,
        windowMs: 60 * 1000,
        failClosed: true,
      }),
    ]);
  } catch {
    return jsonError("Claim details are temporarily unavailable.", 503);
  }

  const denied = !userLimit.allowed ? userLimit : !ipLimit.allowed ? ipLimit : null;
  if (denied) {
    return jsonError(
      denied.backendUnavailable ? "Claim details are temporarily unavailable." : "Too many claim-detail requests. Please retry later.",
      denied.backendUnavailable ? 503 : 429,
      Math.ceil((denied.resetAt - Date.now()) / 1000),
    );
  }

  try {
    const db = getDb();
    const rows = await db
      .select({
        id: venues.id,
        propertyName: venues.propertyName,
        propertyType: venues.propertyType,
        listingType: venues.listingType,
        address: venues.address,
        city: venues.city,
        state: venues.state,
        status: venues.status,
        ownerUid: venues.ownerUid,
        deletedAt: venues.deletedAt,
      })
      .from(venues)
      .where(and(
        eq(venues.id, id),
        inArray(venues.status, ["published", "unclaimed"]),
        isNull(venues.ownerUid),
        isNull(venues.deletedAt),
      ))
      .limit(1);

    const venue = rows[0];
    if (!venue || !isVenueClaimable(venue)) {
      // Do not reveal whether a guessed ID belongs to an owned/deleted record.
      return jsonError("Claimable listing not found.", 404);
    }

    const [activeBookings, activeLeads] = await Promise.all([
      db.select({ id: bookings.id }).from(bookings).where(and(
        eq(bookings.venueId, id),
        inArray(bookings.status, [...ACTIVE_BOOKING_STATUSES]),
        isNull(bookings.deletedAt),
      )).limit(1),
      db.select({ id: leads.id }).from(leads).where(and(
        eq(leads.venueId, id),
        inArray(leads.status, [...ACTIVE_LEAD_STATUSES]),
        isNull(leads.deletedAt),
      )).limit(1),
    ]);

    if (activeBookings.length > 0 || activeLeads.length > 0) {
      return jsonError("This listing requires manual support review before it can be claimed.", 409);
    }

    // Deliberately omit price, description, images, owner/contact details,
    // payout information, status, verification and internal audit metadata.
    return NextResponse.json({
      venue: {
        id: venue.id,
        propertyName: venue.propertyName,
        category: venue.propertyType,
        listingType: venue.listingType,
        address: venue.address,
        city: venue.city,
        state: venue.state,
      },
    }, { headers: PRIVATE_HEADERS });
  } catch {
    return jsonError("Claim details are temporarily unavailable.", 503);
  }
}
