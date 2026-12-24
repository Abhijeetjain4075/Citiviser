// lib/bookingExpiry.ts — Time-based booking hygiene.
//
// Nothing in the guest, host or admin actions can release a date by itself
// when one party stops responding. This module adds the two missing clocks:
//
//   • A quoted inquiry expires when its quote window ends, even if the guest
//     never opens the page again. submitUTR still enforces the same rule
//     exactly, so this sweep is reconciliation, not the only gate.
//   • A `utr_submitted` booking expires when the host does not confirm or
//     reject it inside the verification window, or when the event date is
//     reached. Without it, one inactive host could block a venue forever.
//
// Both sweeps use the project-wide lock order (venue → lead → booking →
// utr_ledger) and re-read every row under `FOR UPDATE`, so a sweep can never
// overwrite a decision that committed a moment earlier. Each booking is its
// own transaction, so one failure cannot roll back the rest of the batch.

import { and, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { dbAtomic, getDb } from "@/db/client";
import { bookings, leads, utrLedger, venues } from "@/db/schema";
import { auditTx } from "@/lib/audit";
import { dispatchNotification } from "@/db/repo/notifications";
import {
  UTR_VERIFICATION_WINDOW_HOURS,
  isUtrVerificationExpired,
} from "@/lib/bookingPolicy";

const HOUR_MS = 60 * 60 * 1000;
const BATCH_LIMIT = 200;

export interface BookingExpirySweepResult {
  expiredQuotes: number;
  expiredBookings: number;
}

/**
 * Mark every `quoted` inquiry whose quote window ended as `expired`.
 * A lead without an expiry is treated as expired: an inquiry that can be paid
 * forever is the bug this rule exists to prevent.
 */
export async function expireStaleQuotes(now: Date = new Date()): Promise<number> {
  const candidates = await getDb()
    .select({ id: leads.id })
    .from(leads)
    .where(and(
      eq(leads.status, "quoted"),
      isNull(leads.deletedAt),
      or(isNull(leads.expiresAt), lt(leads.expiresAt, now)),
    ))
    .limit(BATCH_LIMIT);

  let expired = 0;
  for (const candidate of candidates) {
    const didExpire = await dbAtomic(async (tx) => {
      // Parent-first lock order, identical to submitQuote and submitUTR.
      const preview = await tx
        .select({ venueId: leads.venueId })
        .from(leads)
        .where(eq(leads.id, candidate.id))
        .limit(1);
      if (preview.length === 0) return false;

      const venueRows = await tx
        .select({ id: venues.id })
        .from(venues)
        .where(eq(venues.id, preview[0].venueId))
        .limit(1)
        .for("update");
      if (venueRows.length === 0) return false;

      const rows = await tx
        .select()
        .from(leads)
        .where(eq(leads.id, candidate.id))
        .limit(1)
        .for("update");
      const lead = rows[0];
      if (!lead || lead.deletedAt || lead.status !== "quoted") return false;
      if (lead.expiresAt && new Date(lead.expiresAt).getTime() >= now.getTime()) return false;

      await tx.update(leads).set({ status: "expired", updatedAt: now }).where(eq(leads.id, candidate.id));
      return true;
    });
    if (didExpire) expired += 1;
  }
  return expired;
}

/**
 * Cancel and release every `utr_submitted` booking whose host verification
 * window ended. The UTR stays burned (ledger row moves to `rejected`), because
 * a reference the host never checked must not be reusable on another booking.
 */
export async function expireStaleUtrBookings(now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - UTR_VERIFICATION_WINDOW_HOURS * HOUR_MS);
  // The event date is a text YYYY-MM-DD value. Compare it with today's date in
  // India time, so a booking whose event already started cannot hold the date.
  const todayIst = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const candidates = await getDb()
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(
      eq(bookings.status, "utr_submitted"),
      isNull(bookings.deletedAt),
      or(
        isNull(bookings.utrSubmittedAt),
        lt(bookings.utrSubmittedAt, cutoff),
        sql`${bookings.eventDate} < ${todayIst}`,
      ),
    ))
    .limit(BATCH_LIMIT);

  let expired = 0;
  for (const candidate of candidates) {
    const outcome = await dbAtomic(async (tx) => {
      const pointerRows = await tx
        .select({ venueId: bookings.venueId, leadId: bookings.leadId })
        .from(bookings)
        .where(and(eq(bookings.id, candidate.id), isNull(bookings.deletedAt)))
        .limit(1);
      if (pointerRows.length === 0) return null;
      const pointer = pointerRows[0];

      const venueRows = await tx
        .select({ id: venues.id })
        .from(venues)
        .where(eq(venues.id, pointer.venueId))
        .limit(1)
        .for("update");
      if (venueRows.length === 0) return null;

      if (pointer.leadId) {
        const leadLockRows = await tx
          .select({ id: leads.id })
          .from(leads)
          .where(eq(leads.id, pointer.leadId))
          .limit(1)
          .for("update");
        if (leadLockRows.length === 0) return null;
      }

      const rows = await tx
        .select()
        .from(bookings)
        .where(eq(bookings.id, candidate.id))
        .limit(1)
        .for("update");
      const booking = rows[0];
      if (!booking || booking.deletedAt || booking.status !== "utr_submitted") return null;
      if (!isUtrVerificationExpired(
        { utrSubmittedAt: booking.utrSubmittedAt, eventDate: booking.eventDate },
        now.getTime(),
      )) return null;

      await tx.update(bookings).set({
        status: "cancelled",
        cancelledBy: "system",
        utrRejectedReason: "Verification window expired — the host did not confirm the payment in time.",
        utrVerified: false,
        updatedAt: now,
      }).where(eq(bookings.id, candidate.id));

      // Burn the reference: it can never be reused on another booking.
      await tx.update(utrLedger)
        .set({ status: "rejected", updatedAt: now })
        .where(and(eq(utrLedger.bookingId, candidate.id), eq(utrLedger.status, "held")));

      if (booking.leadId) {
        await tx.update(leads)
          .set({ status: "expired", updatedAt: now })
          .where(and(eq(leads.id, booking.leadId), inArray(leads.status, ["pending_utr"])));
      }

      await auditTx(tx, {
        actor: {},
        action: "booking.expire",
        target: { type: "booking", id: candidate.id },
        metadata: {
          reason: "verification_timeout",
          utrSubmittedAt: booking.utrSubmittedAt,
          eventDate: booking.eventDate,
          windowHours: UTR_VERIFICATION_WINDOW_HOURS,
        },
      });

      return {
        ownerUid: booking.ownerUid,
        guestUid: booking.guestUid,
        venueName: booking.venueName,
        eventDate: booking.eventDate,
      };
    });

    if (!outcome) continue;
    expired += 1;

    // Post-commit, best-effort. A notification failure never re-opens the date.
    try {
      await Promise.all([
        dispatchNotification({
          uid: outcome.ownerUid,
          type: "booking_cancelled",
          title: "Verification window expired",
          message: `The UTR for ${outcome.venueName} on ${outcome.eventDate} was not confirmed within ${UTR_VERIFICATION_WINDOW_HOURS} hours. The booking is cancelled and the date is open again. Contact the guest before taking any further step.`,
          link: "/host/bookings",
        }),
        dispatchNotification({
          uid: outcome.guestUid,
          type: "booking_cancelled",
          title: "Booking verification expired",
          message: `The host did not verify your UTR for ${outcome.venueName} on ${outcome.eventDate} within ${UTR_VERIFICATION_WINDOW_HOURS} hours. The booking is cancelled and the reference cannot be reused. Contact the host about your transfer.`,
          link: "/guest",
        }),
      ]);
    } catch (error: unknown) {
      console.error("[bookingExpiry] notification failed:", error instanceof Error ? error.name : typeof error);
    }
  }
  return expired;
}

/** Daily maintenance entry point used by the cron route. */
export async function runBookingExpirySweep(now: Date = new Date()): Promise<BookingExpirySweepResult> {
  const expiredQuotes = await expireStaleQuotes(now);
  const expiredBookings = await expireStaleUtrBookings(now);
  return { expiredQuotes, expiredBookings };
}
