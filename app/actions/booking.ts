"use server";
// app/actions/booking.ts — Citiviser Booking Engine (Postgres-backed)
//
// ARCHITECTURE (v2 — Supabase-only):
//   • Identity is ALWAYS derived from the verified Supabase JWT session
//     via requireAuth() (lib/auth.ts). Client-supplied UIDs are never
//     trusted for authorization.
//   • Atomic multi-step writes run inside dbAtomic() (postgres-js BEGIN/
//     COMMIT with row-level SELECT ... FOR UPDATE locks so the conflict
//     check + insert is race-safe).
//   • The booking-uniqueness business invariant is ALSO enforced at the
//     database level (db/migrations/0003_booking_integrity.sql) so even a
//     broken app layer cannot double-book a venue/date/slot.

import { revalidatePath } from "next/cache";
import { eq, and, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { dbAtomic } from "@/db/client";
import { venues, leads, bookings, utrLedger } from "@/db/schema";
import { dispatchNotification } from "@/db/repo/notifications";
import { generateId } from "@/lib/id";
import { isValidUTR, canonicalUtr } from "@/lib/utils";
import { requireAuth } from "@/lib/auth";
import type { ActionResult } from "@/types";
import { auditTx } from "@/lib/audit";
import {
  indiaLocalDateTimeToEpoch,
  guestCancellationRefundAmount,
  PLATFORM_ADVANCE_PERCENTAGE,
} from "@/lib/bookingPolicy";
import { ActionError, toActionError } from "@/lib/actionErrors";

// ── 1. SCHEMA VALIDATION ─────────────────────────────────────────────────────
// BookingSchema was the direct-create booking contract; the direct-create
// action was removed (see §2), so the schema went with it.
const UTRSchema = z.object({
  leadId: z.string().trim().min(1, "Lead ID is required"),
  venueId: z.string().trim().min(1, "Venue ID is required"),
  utr:     z.string().trim().regex(/^[a-zA-Z0-9]{12}$/, "UTR must be exactly 12 alphanumeric characters"),
});

// ── AI RISK ENGINE ────────────────────────────────────────────────────────────
function isFraudulentUTR(utr: string): boolean {
  const lower = utr.toLowerCase();
  if (/^(.)\1{11}$/.test(lower)) return true;
  if (lower === "123456789012") return true;
  if (lower === "098765432109") return true;
  return false;
}

// ── 2. CREATE BOOKING (direct flow) — REMOVED ─────────────────────────────────
// Deleted: zero UI consumers (the booking page creates bookings exclusively
// via submitUTR from quoted leads). An unreachable authenticated action that
// mints bookings while bypassing lead/quote/expiry checks is pure attack
// surface, not a feature. Dead code that is also a bypass is removed.

// ── 3. NOTIFY HOST OF NEW LEAD — REMOVED ─────────────────────────────────────
// Deleted during the forensic re-audit: this action had zero UI consumers
// (submitLead in app/actions/leads.ts already dispatches the host
// notification server-side, post-persist) and was an unauthenticated
// notification-flood vector against any host's inbox. Dead code that is
// also an attack surface is removed, not patched.

// ── 4. SUBMIT UTR ─────────────────────────────────────────────────────────────
export async function submitUTR(formData: FormData): Promise<ActionResult> {
  // SECURITY: guest identity comes from the session. The old client-supplied
  // guestUid allowed any caller to attach a UTR to another guest's lead.
  let caller;
  try {
    caller = await requireAuth();
  } catch (err: unknown) {
    return { success: false, error: toActionError(err, "Please sign in to submit your UTR.", "booking.submitUTR") };
  }

  const raw = {
    leadId:  formData.get("leadId")?.toString() || "",
    venueId: formData.get("venueId")?.toString() || "",
    utr:     formData.get("utr")?.toString() || "",
  };

  const parsed = UTRSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const { leadId, venueId } = parsed.data;
  // Canonical form: UTRs are case-insensitive identifiers. Storing raw input
  // let "abcd…12" and "ABCD…12" occupy two ledger keys, defeating the PK
  // replay guard. Normalize once, use everywhere below.
  const utr = canonicalUtr(parsed.data.utr);
  if (!isValidUTR(utr)) return { success: false, error: "UTR must be exactly 12 alphanumeric characters." };
  if (isFraudulentUTR(utr)) return { success: false, error: "Security Engine flagged this UTR as invalid. Please enter the real UTR from your bank app." };

  try {
    const result = await dbAtomic(async (tx) => {
      // A. Read only the venue pointer first. All workflows that may transfer
      // ownership or create bookings/claims lock the venue before dependent
      // lead rows; keep one lock order to avoid cross-workflow deadlocks.
      const leadPreviewRows = await tx
        .select({ venueId: leads.venueId })
        .from(leads)
        .where(eq(leads.id, leadId))
        .limit(1);
      if (leadPreviewRows.length === 0) throw new ActionError("Inquiry not found. It may have expired.");

      // B. Lock the parent venue before locking the lead. A concurrent claim
      // review therefore either completes first or sees the new booking.
      const venueRows = await tx
        .select()
        .from(venues)
        .where(eq(venues.id, leadPreviewRows[0].venueId))
        .limit(1)
        .for("update");
      if (venueRows.length === 0) throw new ActionError("Venue not found.");
      const venue = venueRows[0];

      const leadRows = await tx
        .select()
        .from(leads)
        .where(eq(leads.id, leadId))
        .limit(1)
        .for("update");
      if (leadRows.length === 0) throw new ActionError("Inquiry not found. It may have expired.");
      const lead = leadRows[0];

      if (lead.venueId !== venue.id || venue.id !== venueId) {
        throw new ActionError("Venue does not match this inquiry.");
      }
      if (lead.guestUid !== caller.uid) throw new ActionError("Unauthorised action.");
      if (!["quoted"].includes(lead.status)) {
        throw new ActionError("This inquiry is no longer accepting payments. Please raise a new request.");
      }
      if (!lead.hostQuoteAmount || Number(lead.hostQuoteAmount) <= 0) {
        throw new ActionError("Host quote is missing. Please wait for the host to send a quote.");
      }

      // Enforce lead expiry. Return a result instead of throwing after the
      // update so dbAtomic commits the durable expired state.
      const expiresAtMs = lead.expiresAt
        ? (lead.expiresAt instanceof Date ? lead.expiresAt.getTime() : new Date(lead.expiresAt).getTime())
        : Number.NaN;
      if (!Number.isFinite(expiresAtMs) || Date.now() > expiresAtMs) {
        await tx.update(leads).set({ status: "expired", updatedAt: new Date() }).where(eq(leads.id, leadId));
        return { expired: true as const };
      }

      // The lead form records a date, not a time; apply the one-day rule at
      // the start of that calendar day in India, independent of server TZ.
      const eventDateMs = indiaLocalDateTimeToEpoch(lead.eventDate, "00:00");
      if (eventDateMs === null || eventDateMs < Date.now() + 24 * 60 * 60 * 1000) {
        throw new ActionError("This inquiry's event date has already passed. Please submit a new request.");
      }

      // C. The already-locked venue is revalidated against the authoritative
      // lead row; no second venue lookup or lock-order inversion is needed.
      if (venue.deletedAt || venue.status !== "published") {
        throw new ActionError("This venue is not currently published and cannot accept payment. Please contact the host or choose another venue.");
      }
      if (!venue.hostUpiId) throw new ActionError("This venue cannot accept payments at this time. Please contact support.");
      // Ownerless-but-published venues have nobody to receive the UPI
      // advance — fail with an honest message instead of a cryptic FK error.
      if (!venue.ownerUid) throw new ActionError("This venue is not accepting payments yet. Please contact support.");

      // D. Conflict check
      const conflict = await tx
        .select({ id: bookings.id })
        .from(bookings)
        .where(and(
          eq(bookings.venueId, venueId),
          eq(bookings.eventDate, lead.eventDate),
          inArray(bookings.status, ["slot_locked", "utr_submitted", "confirmed"]),
          isNull(bookings.deletedAt),
        ))
        .limit(1);
      if (conflict.length > 0) {
        throw new ActionError("This slot was just booked by another guest. Please contact the venue for an alternate date.");
      }

      // E. UTR replay protection — ledger row is locked FOR UPDATE so two
      //    concurrent submits with the same UTR serialize; the second sees
      //    the committed row and is rejected. (Also backed by the PK.)
      const utrRows = await tx.select().from(utrLedger).where(eq(utrLedger.utr, utr)).limit(1).for("update");
      if (utrRows.length > 0) throw new ActionError("This UTR has already been used. Please verify your transaction history.");

      // F. Create the booking. The advance percentage is a platform constant
      // (lib/bookingPolicy.ts), not a literal buried in the transaction, so the
      // ledger and the published policy cannot drift apart.
      const advancePct     = PLATFORM_ADVANCE_PERCENTAGE;
      const totalAmount    = Number(lead.hostQuoteAmount);
      const advanceAmount  = Math.round(totalAmount * advancePct / 100);
      const balanceAmount  = totalAmount - advanceAmount;
      const now            = new Date();
      const bookingId      = generateId("book");

      await tx.insert(bookings).values({
        id:                bookingId,
        venueId,
        leadId,
        venueSlug:         venue.slug,
        venueName:         venue.propertyName,
        venueCity:         venue.city,
        venueImage:        venue.coverImage,
        ownerUid:          venue.ownerUid,
        ownerEmail:        venue.ownerEmail ?? "",
        hostName:          venue.ownerName,
        hostPhone:         venue.ownerPhone,
        hostUpiId:         venue.hostUpiId,
        guestUid:          caller.uid,
        guestName:         lead.guestName,
        guestEmail:        lead.guestEmail ?? "",
        guestPhone:        lead.guestPhone,
        eventDate:         lead.eventDate,
        timeSlot:          lead.timeSlot?.trim() || "TBD",
        guestCount:        lead.guestCount,
        eventType:         lead.eventType,
        // Carry the guest's original message onto the booking instead of
        // discarding data the lead already holds.
        specialRequests:   lead.message ? lead.message.slice(0, 1000) : null,
        totalAmount:       String(totalAmount),
        advancePercentage: advancePct,
        advanceAmount:     String(advanceAmount),
        balanceAmount:     String(balanceAmount),
        platformFee:       0,
        utr,
        utrVerified:       false,
        utrSubmittedAt:    now,
        status:            "utr_submitted",
        createdAt:         now,
        updatedAt:         now,
      });

      // G. Update lead to pending_utr
      await tx.update(leads).set({ status: "pending_utr", updatedAt: now }).where(eq(leads.id, leadId));

      // H. Lock the UTR in the ledger
      await tx.insert(utrLedger).values({ utr, bookingId, leadId, guestUid: caller.uid, submittedAt: now });

      // Mandatory audit row commits with the booking + ledger (F-048).
      await auditTx(tx, {
        actor: { uid: caller.uid, email: caller.email ?? undefined },
        action: "booking.utr_submit",
        target: { type: "booking", id: bookingId },
        metadata: { leadId, venueId },
      });

      return {
        expired: false as const,
        bookingId,
        ownerUid:  venue.ownerUid ?? "",
        guestUid:  caller.uid,
        venueName: venue.propertyName,
        guestName: lead.guestName,
        eventDate: lead.eventDate,
        utr,
      };
    });

    if (result.expired) {
      return { success: false, error: "This inquiry has expired. Please submit a new request." };
    }

    // H. Notify both parties (post-commit, best-effort)
    try {
      await Promise.all([
        dispatchNotification({
          uid:     result.ownerUid,
          type:    "booking_created",
          title:   "Guest reports payment — check UTR",
          message: `UTR ${result.utr} submitted by ${result.guestName} for ${result.venueName} on ${result.eventDate}. Check your bank and confirm.`,
          link:    "/host/bookings",
        }),
        dispatchNotification({
          uid:     result.guestUid,
          type:    "booking_created",
          title:   "UTR submitted — awaiting host confirmation ⏳",
          message: `Your UTR for ${result.venueName} on ${result.eventDate} was submitted. The host must check it against their bank statement and confirm the booking.`,
          link:    "/guest",
        }),
      ]);
    } catch (err: unknown) { console.error("Notification failed:", err); }

    revalidatePath("/guest");
    revalidatePath("/host/bookings");
    return { success: true };
  } catch (e: unknown) {
    return { success: false, error: toActionError(e, "UTR submission failed.", "booking.submitUTR") };
  }
}

// ── 5. HOST REJECTS UTR ───────────────────────────────────────────────────────
// UTR LEDGER POLICY (GLM §8): a rejected UTR is NOT deleted. The ledger row
// is flipped to status "rejected" and retained permanently — a transaction
// identifier that a host already refused is burned forever. This prevents a
// fraudulent guest from repeatedly replaying the same UTR against different
// hosts until one confirms without checking their bank statement.
export async function hostRejectBooking(formData: FormData): Promise<ActionResult> {
  let caller;
  try {
    caller = await requireAuth();
  } catch (err: unknown) {
    return { success: false, error: toActionError(err, "Please sign in.", "booking.auth") };
  }
  if (caller.role !== "host" || !caller.isHost || !caller.emailVerified) {
    return { success: false, error: "Verified host access is required." };
  }

  const bookingId = formData.get("bookingId")?.toString() || "";
  const reason    = (formData.get("reason")?.toString() || "Host rejected the UTR").slice(0, 300);
  if (!bookingId) return { success: false, error: "Missing required fields." };

  try {
    const result = await dbAtomic(async (tx) => {
      // Read the immutable parent pointers without locking, then apply the
      // global lock order shared with UTR submission and quote processing:
      // venue -> lead (when present) -> booking.
      const pointerRows = await tx
        .select({ venueId: bookings.venueId, leadId: bookings.leadId })
        .from(bookings)
        .where(and(eq(bookings.id, bookingId), isNull(bookings.deletedAt)))
        .limit(1);
      if (pointerRows.length === 0) throw new ActionError("Booking not found.");
      const pointer = pointerRows[0];

      const venueRows = await tx
        .select({ id: venues.id })
        .from(venues)
        .where(eq(venues.id, pointer.venueId))
        .limit(1)
        .for("update");
      if (venueRows.length === 0) throw new ActionError("Booking venue not found.");

      if (pointer.leadId) {
        const leadLockRows = await tx
          .select({ id: leads.id })
          .from(leads)
          .where(eq(leads.id, pointer.leadId))
          .limit(1)
          .for("update");
        if (leadLockRows.length === 0) throw new ActionError("Booking inquiry not found.");
      }

      const rows = await tx
        .select()
        .from(bookings)
        .where(and(eq(bookings.id, bookingId), isNull(bookings.deletedAt)))
        .limit(1)
        .for("update");
      if (rows.length === 0) throw new ActionError("Booking not found.");
      const booking = rows[0];
      if (booking.venueId !== pointer.venueId || booking.leadId !== pointer.leadId) {
        throw new ActionError("Booking changed during this request. Please retry.");
      }

      if (booking.ownerUid !== caller.uid) {
        throw new ActionError("Unauthorized. You do not own this venue's booking.");
      }
      if (booking.status !== "utr_submitted") {
        throw new ActionError(`Cannot reject a booking in "${booking.status}" state.`);
      }

      const now = new Date();
      await tx.update(bookings).set({
        status:            "cancelled",
        utrRejectedReason: `Host rejected: ${reason}`,
        utrVerified:       false,
        updatedAt:         now,
      }).where(eq(bookings.id, bookingId));

      // Burn the UTR permanently (never delete — replay prevention).
      // Conditional on the 0003 schema being applied so pre-migration
      // deploys no-op instead of failing the reject flow; the ledger PK
      // still guarantees replay safety either way.
      if (booking.utr) {
        await tx.execute(sql`
          UPDATE utr_ledger SET status = 'rejected', updated_at = now()
          WHERE utr = ${booking.utr}
            AND EXISTS (SELECT 1 FROM information_schema.columns
                        WHERE table_name = 'utr_ledger' AND column_name = 'status')
        `);
      }

      if (booking.leadId) {
        // Rejected UTR returns lead to quoted (guest resubmits UTR on same quote),
        // not new (which would lose the price and confuse the tracker).
        await tx.update(leads).set({
          status:    "quoted",
          updatedAt: now,
        }).where(eq(leads.id, booking.leadId));
      }

      await auditTx(tx, {
        actor: { uid: caller.uid, email: caller.email ?? undefined },
        action: "booking.reject",
        target: { type: "booking", id: bookingId },
        metadata: { reason },
      });

      return {
        ownerUid:   booking.ownerUid,
        guestUid:   booking.guestUid,
        venueName:  booking.venueName,
        guestName:  booking.guestName,
        eventDate:  booking.eventDate,
      };
    });

    try {
      await dispatchNotification({
        uid:     result.guestUid,
        type:    "booking_cancelled",
        title:   "Booking cancelled by host",
        message: `The host could not confirm the submitted UTR for ${result.venueName} on ${result.eventDate}. This booking is not confirmed. Check your bank transaction and contact the host before taking further action.`,
        link:    "/guest",
      });
    } catch (err: unknown) { console.error("Notification failed:", err); }

    revalidatePath("/host/bookings");
    revalidatePath("/guest");
    return { success: true };
  } catch (e: unknown) {
    console.error("hostRejectBooking Error:", e instanceof Error ? e.name : typeof e);
    return { success: false, error: toActionError(e, "Failed to reject UTR.", "booking.reject") };
  }
}

// ── 6. CANCEL BOOKING (guest side) ───────────────────────────────────────────
export async function cancelBooking(formData: FormData): Promise<ActionResult<{ refundAmount: number; paymentVerified: boolean; payee: string | null; note: string }>> {
  let caller;
  try {
    caller = await requireAuth();
  } catch (err: unknown) {
    return { success: false, error: toActionError(err, "Please sign in.", "booking.auth") };
  }

  const bookingId = formData.get("bookingId")?.toString() || "";
  const reason    = (formData.get("reason")?.toString() || "Cancelled by guest").slice(0, 300);
  if (!bookingId) return { success: false, error: "Missing required fields." };

  try {
    const result = await dbAtomic(async (tx) => {
      // Read the immutable parent pointers without locking, then apply the
      // global lock order shared with UTR submission and quote processing:
      // venue -> lead (when present) -> booking.
      const pointerRows = await tx
        .select({ venueId: bookings.venueId, leadId: bookings.leadId })
        .from(bookings)
        .where(and(eq(bookings.id, bookingId), isNull(bookings.deletedAt)))
        .limit(1);
      if (pointerRows.length === 0) throw new ActionError("Booking not found.");
      const pointer = pointerRows[0];

      const venueRows = await tx
        .select({ id: venues.id })
        .from(venues)
        .where(eq(venues.id, pointer.venueId))
        .limit(1)
        .for("update");
      if (venueRows.length === 0) throw new ActionError("Booking venue not found.");

      if (pointer.leadId) {
        const leadLockRows = await tx
          .select({ id: leads.id })
          .from(leads)
          .where(eq(leads.id, pointer.leadId))
          .limit(1)
          .for("update");
        if (leadLockRows.length === 0) throw new ActionError("Booking inquiry not found.");
      }

      const rows = await tx
        .select()
        .from(bookings)
        .where(and(eq(bookings.id, bookingId), isNull(bookings.deletedAt)))
        .limit(1)
        .for("update");
      if (rows.length === 0) throw new ActionError("Booking not found.");
      const booking = rows[0];
      if (booking.venueId !== pointer.venueId || booking.leadId !== pointer.leadId) {
        throw new ActionError("Booking changed during this request. Please retry.");
      }

      if (booking.guestUid !== caller.uid) throw new ActionError("Unauthorised action.");
      if (["completed", "cancelled", "refunded"].includes(booking.status)) {
        throw new ActionError("Cannot cancel a booking in this state.");
      }

      // Refund tiers apply to the advance. Stored times are India-local; for
      // date-only lead bookings the established policy uses 23:59 IST.
      const paymentVerified = booking.utrVerified === true;
      const refundAmount = paymentVerified ? guestCancellationRefundAmount(
        Number(booking.advanceAmount), booking.eventDate, booking.timeSlot, Date.now(),
      ) : 0;
      if (refundAmount === null) {
        throw new ActionError("The event date could not be validated. Contact support before cancelling this booking.");
      }

      const now = new Date();
      await tx.update(bookings).set({
        status:            "cancelled",
        utrRejectedReason: reason, // reuse field for cancellation reason
        updatedAt:         now,
      }).where(eq(bookings.id, bookingId));

      // Burn any submitted UTR — the booking is dead, the UTR must not be
      // reusable by anyone. (Conditional on migration 0003 — see reject.)
      if (booking.utr) {
        await tx.execute(sql`
          UPDATE utr_ledger SET status = 'rejected', updated_at = now()
          WHERE utr = ${booking.utr} AND status = 'held'
            AND EXISTS (SELECT 1 FROM information_schema.columns
                        WHERE table_name = 'utr_ledger' AND column_name = 'status')
        `);
      }

      if (booking.leadId) {
        await tx.update(leads).set({
          status:    "rejected",
          updatedAt: now,
        }).where(eq(leads.id, booking.leadId));
      }

      await auditTx(tx, {
        actor: { uid: caller.uid, email: caller.email ?? undefined },
        action: "booking.cancel",
        target: { type: "booking", id: bookingId },
        metadata: { reason, paymentVerified, refundAmount },
      });

      return { ...booking, refundAmount, paymentVerified };
    });

    try {
      await Promise.all([
        dispatchNotification({
          uid:     result.ownerUid,
          type:    "booking_cancelled",
          title:   "Booking cancelled",
          message: `${result.guestName} cancelled their booking at ${result.venueName}.`,
          link:    "/host/bookings",
        }),
        dispatchNotification({
          uid:     result.guestUid,
          type:    "booking_cancelled",
          title:   "Booking cancelled",
          message: `Your booking at ${result.venueName} was cancelled successfully.`,
          link:    "/guest",
        }),
      ]);
    } catch (err: unknown) { console.error("Notification failed:", err); }

    revalidatePath("/guest");
    revalidatePath("/host/bookings");
    return { success: true, data: { refundAmount: result.refundAmount, paymentVerified: result.paymentVerified, payee: result.hostPhone, note: "Any policy refund is settled off-platform by the host. Citiviser does not send or verify the refund." } };
  } catch (e: unknown) {
    return { success: false, error: toActionError(e, "Cancellation failed.", "booking.cancel") };
  }
}

// ── 7. CONFIRM BOOKING (host side) ───────────────────────────────────────────
// SECURITY: payment-state transitions are server-authoritative. The old code
// trusted formData.hostUid — any caller could confirm another host's booking
// and set utrVerified=true (payment forgery).
export async function confirmBooking(formData: FormData): Promise<ActionResult> {
  let caller;
  try {
    caller = await requireAuth();
  } catch (err: unknown) {
    return { success: false, error: toActionError(err, "Please sign in.", "booking.auth") };
  }
  if (caller.role !== "host" || !caller.isHost || !caller.emailVerified) {
    return { success: false, error: "Verified host access is required." };
  }

  const bookingId = formData.get("bookingId")?.toString() || "";
  if (!bookingId) return { success: false, error: "Missing required security parameters." };

  try {
    const result = await dbAtomic(async (tx) => {
      // Read the immutable parent pointers without locking, then apply the
      // global lock order shared with UTR submission and quote processing:
      // venue -> lead (when present) -> booking.
      const pointerRows = await tx
        .select({ venueId: bookings.venueId, leadId: bookings.leadId })
        .from(bookings)
        .where(and(eq(bookings.id, bookingId), isNull(bookings.deletedAt)))
        .limit(1);
      if (pointerRows.length === 0) throw new ActionError("Booking not found.");
      const pointer = pointerRows[0];

      const venueRows = await tx
        .select({ id: venues.id })
        .from(venues)
        .where(eq(venues.id, pointer.venueId))
        .limit(1)
        .for("update");
      if (venueRows.length === 0) throw new ActionError("Booking venue not found.");

      if (pointer.leadId) {
        const leadLockRows = await tx
          .select({ id: leads.id })
          .from(leads)
          .where(eq(leads.id, pointer.leadId))
          .limit(1)
          .for("update");
        if (leadLockRows.length === 0) throw new ActionError("Booking inquiry not found.");
      }

      const rows = await tx
        .select()
        .from(bookings)
        .where(and(eq(bookings.id, bookingId), isNull(bookings.deletedAt)))
        .limit(1)
        .for("update");
      if (rows.length === 0) throw new ActionError("Booking not found.");
      const booking = rows[0];
      if (booking.venueId !== pointer.venueId || booking.leadId !== pointer.leadId) {
        throw new ActionError("Booking changed during this request. Please retry.");
      }

      if (booking.ownerUid !== caller.uid) {
        throw new ActionError("Unauthorized. You do not own this venue's booking.");
      }
      if (booking.status !== "utr_submitted") {
        throw new ActionError(`Cannot confirm a booking in "${booking.status}" state.`);
      }

      const now = new Date();
      await tx.update(bookings).set({
        status:        "confirmed",
        utrVerified:   true,
        utrVerifiedAt: now,
        updatedAt:     now,
      }).where(eq(bookings.id, bookingId));

      if (booking.leadId) {
        await tx.update(leads).set({
          status:    "accepted",
          updatedAt: now,
        }).where(eq(leads.id, booking.leadId));
      }

      // Ledger status is a UTR burn state (held/rejected), not payment
      // verification. Host receipt verification lives on the booking row.
      await auditTx(tx, {
        actor: { uid: caller.uid, email: caller.email ?? undefined },
        action: "booking.confirm",
        target: { type: "booking", id: bookingId },
      });
      return booking;
    });

    try {
      await dispatchNotification({
        uid:     result.guestUid,
        type:    "booking_confirmed",
        title:   "Booking confirmed! 🎉",
        message: `${result.venueName} is yours on ${result.eventDate}. See you there!`,
        link:    "/guest",
      });
    } catch (err: unknown) { console.error("Notification failed:", err); }

    revalidatePath("/host/bookings");
    revalidatePath("/guest");
    return { success: true };
  } catch (e: unknown) {
    console.error("Confirmation Error:", e instanceof Error ? e.name : typeof e);
    return { success: false, error: toActionError(e, "Failed to confirm booking. Please try again.", "booking.confirm") };
  }
}

// ── 8. LINK ANONYMOUS LEAD TO REAL ACCOUNT ────────────────────────────────────
// SECURITY MODEL (v3 — capability-based): the unguessable leadId (generateId
// random token, same secret that guards /track/[leadId]) IS the capability.
// The previous phone-match check was client-supplied FormData — knowing a
// guest's phone number (semi-public) would have authorized a hijack. Rules:
//   • The lead must be anonymous (guestUid IS NULL) or already owned by the
//     caller (idempotent re-link).
//   • The caller's verified identity becomes the owner.
//   • A supplied phone is treated as optional METADATA (never authorization).
export async function linkAnonLeadToRealUser(formData: FormData): Promise<ActionResult> {
  let caller;
  try {
    caller = await requireAuth();
  } catch (err: unknown) {
    return { success: false, error: toActionError(err, "Please sign in.", "booking.auth") };
  }

  const leadId = formData.get("leadId")?.toString() || "";
  const phone  = (formData.get("phone")?.toString() || "").replace(/\D/g, "").slice(0, 10);
  if (!leadId) return { success: false, error: "Missing required fields." };

  try {
    await dbAtomic(async (tx) => {
      const leadRows = await tx.select().from(leads).where(eq(leads.id, leadId)).limit(1).for("update");
      if (leadRows.length === 0) throw new ActionError("Lead not found.");
      const lead = leadRows[0];

      // Capability check: anonymous leads are claimable via their secret
      // leadId; already-owned leads re-link only for their owner.
      if (lead.guestUid !== null && lead.guestUid !== caller.uid) {
        throw new ActionError("Unauthorised — this inquiry already belongs to another account.");
      }
      if (lead.guestUid === caller.uid) return; // idempotent no-op
      if (["accepted", "rejected", "archived"].includes(lead.status)) {
        throw new ActionError("Lead is already in a terminal state.");
      }

      const now = new Date();
      await tx.update(leads).set({
        guestUid:  caller.uid,
        guestEmail: caller.email ?? lead.guestEmail,
        // Optional metadata refinement — NOT an authorization factor
        ...(phone.length === 10 ? { guestPhone: phone } : {}),
        updatedAt: now,
      }).where(eq(leads.id, leadId));

      // NOTE: bookings always carry a verified guestUid (creation requires
      // auth), so anonymous bookings cannot exist — no re-owning needed.
    });

    return { success: true };
  } catch (e: unknown) {
    return { success: false, error: toActionError(e, "Lead link failed.", "booking.linkLead") };
  }
}

// ── 9. HOST QUOTE SUBMISSION (was client-side Firestore updateDoc) ───────────
// SECURITY: the quote page previously wrote the quote directly to Firestore
// from the browser with no ownership check. Identity + ownership are now
// verified server-side inside one atomic transaction.
const QuoteSchema = z.object({
  leadId:          z.string().trim().min(1).max(120),
  hostQuoteAmount: z.coerce.number().finite().min(500, "Quote must be at least ₹500").max(10000000),
  hostQuote:       z.string().trim().max(2000).optional(),
  timeSlot:        z.string().trim().max(40).optional(),
});

export async function submitQuote(formData: FormData): Promise<ActionResult> {
  let caller;
  try {
    caller = await requireAuth();
  } catch {
    return { success: false, error: "Please sign in to submit a quote." };
  }
  if (caller.role !== "host" || !caller.isHost || !caller.emailVerified) {
    return { success: false, error: "Verified host access is required." };
  }

  const parsed = QuoteSchema.safeParse({
    leadId: formData.get("leadId")?.toString() ?? "",
    hostQuoteAmount: formData.get("hostQuoteAmount"),
    hostQuote: formData.get("hostQuote")?.toString() || undefined,
    timeSlot: formData.get("timeSlot")?.toString() || undefined,
  });
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid quote." };
  const data = parsed.data;

  try {
    const result = await dbAtomic(async (tx) => {
      // Keep the global lock order stable with claim approval and UTR submit:
      // discover the parent key, lock venue, then lock the dependent lead.
      const leadPreviewRows = await tx
        .select({ venueId: leads.venueId })
        .from(leads)
        .where(eq(leads.id, data.leadId))
        .limit(1);
      if (leadPreviewRows.length === 0) throw new ActionError("Inquiry not found.");

      const venueRows = await tx
        .select()
        .from(venues)
        .where(eq(venues.id, leadPreviewRows[0].venueId))
        .limit(1)
        .for("update");
      if (venueRows.length === 0) throw new ActionError("Venue not found.");
      const venue = venueRows[0];

      const leadRows = await tx
        .select()
        .from(leads)
        .where(eq(leads.id, data.leadId))
        .limit(1)
        .for("update");
      if (leadRows.length === 0) throw new ActionError("Inquiry not found.");
      const lead = leadRows[0];

      if (lead.venueId !== venue.id) throw new ActionError("Inquiry and venue do not match.");
      if (venue.deletedAt || venue.status !== "published") {
        throw new ActionError("This listing is not currently accepting quotes.");
      }
      if (!venue.ownerUid) {
        throw new ActionError("This listing does not have an approved host. Submit a claim request through the Host Portal and wait for administrator review.");
      }
      if (venue.ownerUid !== caller.uid) {
        throw new ActionError("Unauthorized. This inquiry is not for your venue.");
      }
      if (!["new", "pinged"].includes(lead.status)) {
        throw new ActionError(`Cannot quote a lead in "${lead.status}" state.`);
      }

      const now = new Date();
      const expiresAt = new Date(now.getTime() + 48 * 60 * 60 * 1000);
      await tx.update(leads).set({
        status: "quoted",
        hostQuote: data.hostQuote ?? null,
        hostQuoteAmount: String(data.hostQuoteAmount),
        timeSlot: data.timeSlot ?? lead.timeSlot,
        expiresAt,
        readByHost: true,
        updatedAt: now,
      }).where(eq(leads.id, data.leadId));

      await auditTx(tx, {
        actor: { uid: caller.uid, email: caller.email ?? undefined },
        action: "lead.quote",
        target: { type: "lead", id: data.leadId },
        metadata: { amount: String(data.hostQuoteAmount), venueId: venue.id },
      });

      return { guestUid: lead.guestUid, venueId: lead.venueId };
    });

    if (result.guestUid) {
      try {
        await dispatchNotification({
          uid: result.guestUid,
          type: "booking_created",
          title: "You've received a quote! 💬",
          message: "The host has sent a quote. Review the terms; if you accept, payment is made directly to the host by UPI. The inquiry is not confirmed until the host confirms it.",
          link: `/track/${data.leadId}`,
        });
      } catch (err: unknown) {
        console.error("[booking] quote notification failed:", err instanceof Error ? err.name : "UnknownError");
      }
    }

    revalidatePath("/host/bookings");
    return { success: true };
  } catch (error: unknown) {
    console.error("[booking] quote submission failed:", error instanceof Error ? error.name : "UnknownError");
    return { success: false, error: toActionError(error, "Failed to submit quote. Please retry.", "booking.quote") };
  }
}
