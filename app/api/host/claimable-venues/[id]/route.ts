import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray, isNull, notExists } from "drizzle-orm";
import { getDb } from "@/db/client";
import { bookings, leads, venues } from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { checkRateLimit, getClientIP } from "@/lib/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE_HEADERS = { "Cache-Control": "private, no-store, max-age=0" } as const;
const CLAIMABLE_STATUSES = ["published", "unclaimed"] as const;
const ACTIVE_BOOKING_STATUSES = ["slot_locked", "utr_submitted", "confirmed"] as const;
const ACTIVE_LEAD_STATUSES = ["new", "pinged", "quoted", "pending_utr", "accepted", "paid"] as const;

function jsonError(message: string, status: number, retryAfter?: number) {
  return NextResponse.json({ error: message }, {
    status,
    headers: { ...PRIVATE_HEADERS, ...(retryAfter ? { "Retry-After": String(Math.max(1, retryAfter)) } : {}) },
  });
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  let caller;
  try { caller = await requireAuth(); }
  catch { return jsonError("Sign in to review this existing listing.", 401); }

  if (!caller.email || !caller.emailVerified) {
    return jsonError("Verify your email address before requesting a listing claim.", 403);
  }

  const { id } = await ctx.params;
  if (!id || id.length > 120) return jsonError("Invalid venue ID.", 400);

  try {
    const [userLimit, ipLimit] = await Promise.all([
      checkRateLimit({ key: `host-claim-context:user:${caller.uid}`, max: 30, windowMs: 60_000, failClosed: true }),
      checkRateLimit({ key: `host-claim-context:ip:${getClientIP(req)}`, max: 60, windowMs: 60_000, failClosed: true }),
    ]);
    const limited = !userLimit.allowed ? userLimit : !ipLimit.allowed ? ipLimit : null;
    if (limited) {
      return jsonError(
        limited.backendUnavailable ? "Listing claim is temporarily unavailable." : "Too many claim lookups. Please wait before trying again.",
        limited.backendUnavailable ? 503 : 429,
        Math.ceil((limited.resetAt - Date.now()) / 1000),
      );
    }
  } catch {
    return jsonError("Listing claim is temporarily unavailable.", 503);
  }

  try {
    const db = getDb();
    const activeBooking = db.select({ id: bookings.id }).from(bookings).where(and(
      eq(bookings.venueId, venues.id),
      inArray(bookings.status, [...ACTIVE_BOOKING_STATUSES]),
      isNull(bookings.deletedAt),
    ));
    const activeLead = db.select({ id: leads.id }).from(leads).where(and(
      eq(leads.venueId, venues.id),
      inArray(leads.status, [...ACTIVE_LEAD_STATUSES]),
      isNull(leads.deletedAt),
    ));

    const rows = await db.select({
      id: venues.id,
      propertyName: venues.propertyName,
      propertyType: venues.propertyType,
      listingType: venues.listingType,
      city: venues.city,
      state: venues.state,
    }).from(venues).where(and(
      eq(venues.id, id),
      isNull(venues.ownerUid),
      isNull(venues.deletedAt),
      inArray(venues.status, [...CLAIMABLE_STATUSES]),
      notExists(activeBooking),
      notExists(activeLead),
    )).limit(1);

    const venue = rows[0];
    if (!venue) return jsonError("This listing is not available to claim. It may already have an owner or require support review.", 404);

    return NextResponse.json({ venue: { ...venue, claimable: true } }, { headers: PRIVATE_HEADERS });
  } catch {
    return jsonError("Unable to load this listing for claim review.", 503);
  }
}
