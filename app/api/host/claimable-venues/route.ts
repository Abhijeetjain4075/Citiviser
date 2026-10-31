import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, ilike, inArray, isNull, notExists, or } from "drizzle-orm";
import { getDb } from "@/db/client";
import { bookings, leads, venues } from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { checkRateLimit, getClientIP } from "@/lib/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE_HEADERS = { "Cache-Control": "private, no-store, max-age=0" } as const;
const CLAIMABLE_STATUSES = ["published", "unclaimed"] as const;
const ACTIVE_BOOKING_STATUSES = ["slot_locked", "utr_submitted", "confirmed"] as const;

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
    return jsonError("Sign in to search for an existing listing.", 401);
  }

  if (!caller.email || !caller.emailVerified) {
    return jsonError("Verify your email address before searching for claimable listings.", 403);
  }

  const rawQuery = req.nextUrl.searchParams.get("q") ?? "";
  const query = rawQuery.trim().replace(/\s+/g, " ");
  if (query.length < 3 || query.length > 80) {
    return jsonError("Enter at least 3 characters (maximum 80) to search.", 400);
  }

  let rateLimit;
  try {
    const [userLimit, ipLimit] = await Promise.all([
      checkRateLimit({
        key: `host-claim-search:user:${caller.uid}`,
        max: 24,
        windowMs: 60 * 1000,
        failClosed: true,
      }),
      checkRateLimit({
        key: `host-claim-search:ip:${getClientIP(req)}`,
        max: 36,
        windowMs: 60 * 1000,
        failClosed: true,
      }),
    ]);
    rateLimit = !userLimit.allowed ? userLimit : !ipLimit.allowed ? ipLimit : null;
  } catch {
    return jsonError("Existing listing search is temporarily unavailable.", 503);
  }

  if (rateLimit) {
    return jsonError(
      rateLimit.backendUnavailable
        ? "Existing listing search is temporarily unavailable."
        : "Too many searches. Please wait before trying again.",
      rateLimit.backendUnavailable ? 503 : 429,
      Math.ceil((rateLimit.resetAt - Date.now()) / 1000),
    );
  }

  // Escape SQL LIKE metacharacters; searching is prefix-based to avoid a
  // leading-wildcard scan as the inventory grows.
  const escaped = query.replace(/[\\%_]/g, "\\$&");
  const prefix = `${escaped}%`;

  try {
    const db = getDb();
    const activeBooking = db
      .select({ id: bookings.id })
      .from(bookings)
      .where(and(
        eq(bookings.venueId, venues.id),
        inArray(bookings.status, [...ACTIVE_BOOKING_STATUSES]),
        isNull(bookings.deletedAt),
      ));
    const activeLead = db
      .select({ id: leads.id })
      .from(leads)
      .where(and(
        eq(leads.venueId, venues.id),
        inArray(leads.status, ["new", "pinged", "quoted", "pending_utr", "accepted", "paid"]),
        isNull(leads.deletedAt),
      ));

    const rows = await db
      .select({
        id: venues.id,
        slug: venues.slug,
        propertyName: venues.propertyName,
        propertyType: venues.propertyType,
        listingType: venues.listingType,
        city: venues.city,
        state: venues.state,
      })
      .from(venues)
      .where(and(
        isNull(venues.ownerUid),
        isNull(venues.deletedAt),
        inArray(venues.status, [...CLAIMABLE_STATUSES]),
        notExists(activeBooking),
        notExists(activeLead),
        or(
          ilike(venues.propertyName, prefix),
          ilike(venues.city, prefix),
          ilike(venues.address, prefix),
        ),
      ))
      .orderBy(desc(venues.createdAt))
      .limit(20);

    return NextResponse.json({
      venues: rows.map((row) => ({
        id: row.id,
        slug: row.slug,
        propertyName: row.propertyName,
        category: row.propertyType,
        listingType: row.listingType,
        city: row.city,
        state: row.state,
      })),
    }, { headers: PRIVATE_HEADERS });
  } catch {
    return jsonError("Unable to search existing listings right now.", 503);
  }
}
