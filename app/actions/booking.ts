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
import { dbAtomic, getDb } from "@/db/client";
import { venues, leads, bookings, utrLedger } from "@/db/schema";
import { completeBooking as completeBookingRecord, reportBookingRefund } from "@/db/repo/bookings";
import { dispatchNotification } from "@/db/repo/notifications";
import { generateId } from "@/lib/id";
import { IDEMPOTENCY_KEY_PATTERN, todayIST } from "@/lib/utils";
import { checkUtr, UTR_ERROR_MESSAGES } from "@/lib/utr";
import {
  bookingStartEpoch,
  canGuestCancel,
  canHostCancel,
  guestRefundDue,
  hostCancellationRefundDue,
  type RefundDueReason,
} from "@/lib/paymentState";
import { requireAuth } from "@/lib/auth";
import type { ActionResult } from "@/types";
import { auditTx } from "@/lib/audit";
import {
  indiaLocalDateTimeToEpoch,
  PLATFORM_ADVANCE_PERCENTAGE,
} from "@/lib/bookingPolicy";
import {
  computeStayQuote,
  formatStayRange,
  quoteExpiryForStay,
} from "@/lib/stayBooking";
import { ActionError, toActionError } from "@/lib/actionErrors";
import { checkRefundNote } from "@/lib/refundNote";
import { BookingPolicyError } from "@/lib/bookingStateMachine";

// ── 1. SCHEMA VALIDATION ─────────────────────────────────────────────────────
// BookingSchema was the direct-create booking contract; the direct-create
// action was removed (see §2), so the schema went with it.
const UTRSchema = z.object({
  leadId: z.string().trim().min(1, "Lead ID is required"),
  venueId: z.string().trim().min(1, "Venue ID is required"),
  utr:     z.string().trim().regex(/^[a-zA-Z0-9]{12}$/, "UTR must be exactly 12 alphanumeric characters"),
});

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
  // replay guard. One validator also rejects inner spaces and placeholders,
  // so a mistyped reference cannot be silently coerced into another one.
  const utrCheck = checkUtr(parsed.data.utr);
  if (!utrCheck.ok) return { success: false, error: UTR_ERROR_MESSAGES[utrCheck.reason] };
  const utr = utrCheck.utr;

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

      // Idempotent retry: a lost response must not make a committed payment
      // submission look failed, and it must not create a second booking. The
      // lead lock serialises retries for the same inquiry; the UTR ledger is
      // still the global replay guard for every other inquiry.
      if (lead.status !== "quoted") {
        if (["pending_utr", "accepted", "paid"].includes(lead.status)) {
          const existingRows = await tx
            .select()
            .from(bookings)
            .where(and(
              eq(bookings.leadId, leadId),
              eq(bookings.guestUid, caller.uid),
              eq(bookings.utr, utr),
              isNull(bookings.deletedAt),
            ))
            .limit(1);
          const existing = existingRows[0];
          if (existing && ["utr_submitted", "confirmed", "completed"].includes(existing.status)) {
            return { expired: false as const, idempotent: true as const };
          }
        }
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

      // The lead form records a date, not a time; apply the day rule at the
      // start of that calendar day in India, independent of server TZ. A stay
      // may start today (India); an event still needs a full day of notice.
      const isStayLead = lead.dateMode === "stay";
      if (
        isStayLead
        && (!lead.stayCheckOut || !lead.stayNights || lead.stayCheckIn !== lead.eventDate)
      ) {
        throw new ActionError("This stay inquiry has no valid date range. Please submit a new request.");
      }
      const eventDateMs = indiaLocalDateTimeToEpoch(lead.eventDate, "00:00");
      const dateFloorMs = isStayLead
        ? indiaLocalDateTimeToEpoch(todayIST(), "00:00")
        : Date.now() + 24 * 60 * 60 * 1000;
      if (eventDateMs === null || dateFloorMs === null || eventDateMs < dateFloorMs) {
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

      // D. Conflict check. The venue row is locked above, so this read cannot
      // race another booking creation for the same venue. The predicate is the
      // half-open day-range overlap: an event occupies one day, a stay occupies
      // [check-in, check-out). The database trigger enforces the same rule for
      // direct SQL writes.
      const requestedEnd = lead.stayCheckOut ?? null;
      const conflict = await tx
        .select({ id: bookings.id })
        .from(bookings)
        .where(and(
          eq(bookings.venueId, venueId),
          inArray(bookings.status, ["slot_locked", "utr_submitted", "confirmed"]),
          isNull(bookings.deletedAt),
          sql`to_date(${bookings.eventDate}, 'YYYY-MM-DD') < coalesce(to_date(${requestedEnd}, 'YYYY-MM-DD'), to_date(${lead.eventDate}, 'YYYY-MM-DD') + 1)`,
          sql`coalesce(to_date(${bookings.checkoutDate}, 'YYYY-MM-DD'), to_date(${bookings.eventDate}, 'YYYY-MM-DD') + 1) > to_date(${lead.eventDate}, 'YYYY-MM-DD')`,
        ))
        .limit(1);
      if (conflict.length > 0) {
        throw new ActionError("These dates were just booked by another guest. Please contact the venue for an alternate date.");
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
        // Stay facts travel with the booking. A one-day event keeps all three
        // NULL, so legacy event rows are never misread as stays.
        checkoutDate:      isStayLead ? lead.stayCheckOut : null,
        nights:            isStayLead ? lead.stayNights : null,
        nightlyRate:       isStayLead ? lead.quoteNightlyRate : null,
        feesAmount:        isStayLead ? (lead.quoteFees ?? "0") : "0",
        taxesIncluded:     lead.quoteTaxesIncluded === true,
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
        idempotent: false as const,
        bookingId,
        ownerUid:  venue.ownerUid ?? "",
        guestUid:  caller.uid,
        venueName: venue.propertyName,
        guestName: lead.guestName,
        eventDate: lead.eventDate,
        dateLabel: isStayLead && lead.stayCheckOut && lead.stayNights
          ? formatStayRange({ checkIn: lead.eventDate, checkOut: lead.stayCheckOut, nights: lead.stayNights })
          : lead.eventDate,
        utr,
      };
    });

    if (result.expired) {
      return { success: false, error: "This inquiry has expired. Please submit a new request." };
    }

    // A retry that found the committed booking returns the same success result
    // without sending a second notification.
    if (result.idempotent) {
      revalidatePath("/guest");
      revalidatePath("/host/bookings");
      return { success: true };
    }

    // H. Notify both parties (post-commit, best-effort)
    try {
      await Promise.all([
        dispatchNotification({
          uid:     result.ownerUid,
          type:    "booking_created",
          title:   "Guest reports payment — check UTR",
          message: `UTR ${result.utr} submitted by ${result.guestName} for ${result.venueName} — ${result.dateLabel}. Check your bank and confirm.`,
          link:    "/host/bookings",
        }),
        dispatchNotification({
          uid:     result.guestUid,
          type:    "booking_created",
          title:   "UTR submitted — awaiting host confirmation ⏳",
          message: `Your UTR for ${result.venueName} (${result.dateLabel}) was submitted. The host must check it against their bank statement and confirm the booking.`,
          link:    "/guest",
        }),
      ]);
    } catch (err: unknown) { console.error("Notification failed:", err); }

    revalidatePath("/guest");
    revalidatePath("/host/bookings");
    return { success: true };
  } catch (e: unknown) {
    const code = (e as { code?: unknown; cause?: { code?: unknown } } | null)?.code
      ?? (e as { cause?: { code?: unknown } } | null)?.cause?.code;
    if (code === "23505" || code === "23P01") {
      // A concurrent winner committed first (unique index or the range
      // trigger). Do not expose the constraint name, but tell the guest what
      // to do next.
      return { success: false, error: "These dates or this UTR were already used. Refresh the page and try again." };
    }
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
        .select({ id: venues.id, ownerUid: venues.ownerUid })
        .from(venues)
        .where(eq(venues.id, pointer.venueId))
        .limit(1)
        .for("update");
      if (venueRows.length === 0) throw new ActionError("Booking venue not found.");
      const venue = venueRows[0];

      // Keep the locked inquiry row: its date mode decides the fresh quote
      // window, so no second lookup is needed after the booking lock.
      let lockedLead: { dateMode: string; stayCheckIn: string | null } | null = null;
      if (pointer.leadId) {
        const leadLockRows = await tx
          .select({ id: leads.id, dateMode: leads.dateMode, stayCheckIn: leads.stayCheckIn })
          .from(leads)
          .where(eq(leads.id, pointer.leadId))
          .limit(1)
          .for("update");
        if (leadLockRows.length === 0) throw new ActionError("Booking inquiry not found.");
        lockedLead = leadLockRows[0];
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
      if (venue.ownerUid !== booking.ownerUid) {
        throw new ActionError("Venue ownership changed after payment was submitted. Contact support before rejecting.");
      }
      if (
        booking.status === "cancelled"
        && booking.cancelledBy === "host"
        && booking.utrRejectedReason === `Host rejected: ${reason}`
      ) {
        return { idempotent: true as const };
      }
      if (booking.status !== "utr_submitted") {
        throw new ActionError(`Cannot reject a booking in "${booking.status}" state.`);
      }

      const now = new Date();
      await tx.update(bookings).set({
        status:            "cancelled",
        cancelledBy:       "host",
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
        // Rejected UTR returns the lead to quoted so the guest can submit a new
        // reference. The old expiry may have elapsed during host review, so the
        // quote gets a fresh window; otherwise the guest could never pay again.
        // A stay quote still cannot outlive check-in.
        const expiresAt = lockedLead?.dateMode === "stay" && lockedLead.stayCheckIn
          ? quoteExpiryForStay(now.getTime(), lockedLead.stayCheckIn)
          : new Date(now.getTime() + 48 * 60 * 60 * 1000);
        await tx.update(leads).set({
          status:    "quoted",
          expiresAt,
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
        idempotent: false as const,
        ownerUid:   booking.ownerUid,
        guestUid:   booking.guestUid,
        venueName:  booking.venueName,
        guestName:  booking.guestName,
        eventDate:  booking.eventDate,
      };
    });

    if (result.idempotent) {
      revalidatePath("/host/bookings");
      revalidatePath("/guest");
      return { success: true };
    }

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
const CancelSchema = z.object({
  bookingId: z.string().trim().min(1, "Booking ID is required"),
  reason: z.string().trim().max(300).optional(),
  // Client-generated retry key: the same key replays the original result
  // instead of failing with "already cancelled" after a lost response.
  idempotencyKey: z.string().trim().regex(IDEMPOTENCY_KEY_PATTERN, "Missing or invalid cancellation key."),
});

export async function cancelBooking(formData: FormData): Promise<ActionResult<{ refundDueAmount: number; refundDueReason: RefundDueReason; paymentVerified: boolean; payee: string | null; note: string }>> {
  let caller;
  try {
    caller = await requireAuth();
  } catch (err: unknown) {
    return { success: false, error: toActionError(err, "Please sign in.", "booking.auth") };
  }

  const parsed = CancelSchema.safeParse({
    bookingId: formData.get("bookingId")?.toString() ?? "",
    reason: formData.get("reason")?.toString() || undefined,
    idempotencyKey: formData.get("idempotencyKey")?.toString() ?? "",
  });
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
  const bookingId = parsed.data.bookingId;
  const reason = parsed.data.reason || "Cancelled by guest";
  const idempotencyKey = parsed.data.idempotencyKey;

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

      // Idempotent replay: the first call committed the cancellation and its
      // refund quote. A retry with the same key must return that result, not
      // fail. A different key on a dead booking is a genuine second action.
      if (booking.status === "cancelled" || booking.status === "refunded") {
        if (booking.cancelledBy === "guest" && booking.cancelIdempotencyKey === idempotencyKey) {
          return {
            idempotent: true as const,
            booking,
            refundDueAmount: Number(booking.refundDueAmount ?? 0),
            refundDueReason: (booking.refundDueReason ?? "guest_cancel_unpaid") as RefundDueReason,
            paymentVerified: booking.utrVerified === true,
          };
        }
        throw new ActionError("Cannot cancel a booking in this state.");
      }

      // Guests can cancel only before the event or stay starts (India time).
      // After the start, only the host or support can act; the guest must use
      // the dispute path.
      const now = new Date();
      const nowMs = now.getTime();
      const permission = canGuestCancel(booking, nowMs);
      if (!permission.allowed) {
        throw new ActionError(
          permission.reason === "event_started"
            ? "This event or stay has already started. Contact the host, or Citiviser support for a dispute."
            : "Cannot cancel a booking in this state.",
        );
      }

      // The result is a refund DUE calculation, not a refund sent. The host
      // must separately report any money they send back.
      const paymentVerified = booking.utrVerified === true;
      let refundDueAmount = 0;
      let refundDueReason: RefundDueReason = "guest_cancel_unpaid";
      if (paymentVerified) {
        const due = guestRefundDue(
          Number(booking.advanceAmount), bookingStartEpoch(booking), nowMs,
        );
        if (due === null) {
          throw new ActionError("The event date could not be validated. Contact support before cancelling this booking.");
        }
        refundDueAmount = due.amount;
        refundDueReason = due.reason;
      }

      await tx.update(bookings).set({
        status:                 "cancelled",
        cancelledBy:            "guest",
        cancelIdempotencyKey:   idempotencyKey,
        refundDueAmount:        refundDueAmount.toFixed(2),
        refundDueReason,
        refundDueCalculatedAt:  now,
        utrRejectedReason:      reason, // reuse field for cancellation reason
        updatedAt:              now,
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
        metadata: { reason, paymentVerified, refundDueAmount, refundDueReason, refundReported: false },
      });

      return {
        idempotent: false as const,
        booking,
        refundDueAmount,
        refundDueReason,
        paymentVerified,
      };
    });

    const data = {
      refundDueAmount: result.refundDueAmount,
      refundDueReason: result.refundDueReason,
      paymentVerified: result.paymentVerified,
      payee: result.booking.hostPhone,
      note: "The amount shown is what the host owes under the policy. Citiviser has not sent this refund. The host has not reported sending it.",
    };

    if (result.idempotent) {
      revalidatePath("/guest");
      revalidatePath("/host/bookings");
      return { success: true, data };
    }

    try {
      await Promise.all([
        dispatchNotification({
          uid:     result.booking.ownerUid,
          type:    "booking_cancelled",
          title:   "Booking cancelled",
          message: result.paymentVerified
            ? `${result.booking.guestName} cancelled their booking at ${result.booking.venueName}. Policy refund due from you: ₹${result.refundDueAmount.toLocaleString("en-IN")}. This is a calculation, not a payment you made. Report the refund in your dashboard after you send it.`
            : `${result.booking.guestName} cancelled their booking at ${result.booking.venueName}. No payment was confirmed by you, so no refund is due.`,
          link:    "/host/bookings",
        }),
        dispatchNotification({
          uid:     result.booking.guestUid,
          type:    "booking_cancelled",
          title:   "Booking cancelled",
          message: result.paymentVerified
            ? `Your booking at ${result.booking.venueName} was cancelled. The host owes ₹${result.refundDueAmount.toLocaleString("en-IN")} under the policy and has not reported sending it. Citiviser does not send or verify refunds.`
            : `Your booking at ${result.booking.venueName} was cancelled. The host did not confirm a payment, so the app records no refund amount. If you transferred money, contact the host and your bank.`,
          link:    "/guest",
        }),
      ]);
    } catch (err: unknown) { console.error("Notification failed:", err); }

    revalidatePath("/guest");
    revalidatePath("/host/bookings");
    return { success: true, data };
  } catch (e: unknown) {
    return { success: false, error: toActionError(e, "Cancellation failed.", "booking.cancel") };
  }
}

// ── 6b. HOST CANCELS A CONFIRMED BOOKING ─────────────────────────────────────
// A host cancellation is a promise to return the whole confirmed advance. The
// app records the obligation; it cannot send or verify the money. Only the
// booking host may act, and only before the event or stay starts.
export async function hostCancelBooking(formData: FormData): Promise<ActionResult<{ refundDueAmount: number }>> {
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
  const reason = (formData.get("reason")?.toString() || "Host cancelled").trim().slice(0, 300);
  if (!bookingId) return { success: false, error: "Missing required fields." };
  if (reason.length < 3) return { success: false, error: "Give a reason of at least 3 characters." };

  try {
    const result = await dbAtomic(async (tx) => {
      const pointerRows = await tx
        .select({ venueId: bookings.venueId, leadId: bookings.leadId })
        .from(bookings)
        .where(and(eq(bookings.id, bookingId), isNull(bookings.deletedAt)))
        .limit(1);
      if (pointerRows.length === 0) throw new ActionError("Booking not found.");
      const pointer = pointerRows[0];

      const venueRows = await tx
        .select({ id: venues.id, ownerUid: venues.ownerUid })
        .from(venues)
        .where(eq(venues.id, pointer.venueId))
        .limit(1)
        .for("update");
      if (venueRows.length === 0) throw new ActionError("Booking venue not found.");
      const venue = venueRows[0];

      if (pointer.leadId) {
        const leadRows = await tx
          .select({ id: leads.id })
          .from(leads)
          .where(eq(leads.id, pointer.leadId))
          .limit(1)
          .for("update");
        if (leadRows.length === 0) throw new ActionError("Booking inquiry not found.");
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
      if (venue.ownerUid !== booking.ownerUid) {
        throw new ActionError("Venue ownership changed. Contact support before cancelling.");
      }

      // Retry with the same reason on an already host-cancelled booking is safe.
      if (booking.status === "cancelled" && booking.cancelledBy === "host") {
        return { idempotent: true as const, booking, refundDueAmount: Number(booking.refundDueAmount ?? 0) };
      }

      const now = new Date();
      const permission = canHostCancel(booking, now.getTime());
      if (!permission.allowed) {
        throw new ActionError(
          permission.reason === "event_started"
            ? "This event or stay has already started. Contact Citiviser support; the dispute path applies."
            : "Only a confirmed booking can be cancelled by the host.",
        );
      }

      const refundDueAmount = hostCancellationRefundDue(Number(booking.advanceAmount));
      await tx.update(bookings).set({
        status:                "cancelled",
        cancelledBy:           "host",
        utrRejectedReason:     `Host cancelled: ${reason}`,
        refundDueAmount:       refundDueAmount.toFixed(2),
        refundDueReason:       "host_cancel_full",
        refundDueCalculatedAt: now,
        updatedAt:             now,
      }).where(eq(bookings.id, bookingId));

      if (booking.leadId) {
        await tx.update(leads).set({ status: "cancelled", updatedAt: now }).where(eq(leads.id, booking.leadId));
      }

      await auditTx(tx, {
        actor: { uid: caller.uid, email: caller.email ?? undefined },
        action: "booking.host_cancel",
        target: { type: "booking", id: bookingId },
        metadata: { reason, refundDueAmount, refundReported: false, paymentVerified: booking.utrVerified === true },
      });

      return { idempotent: false as const, booking, refundDueAmount };
    });

    if (!result.idempotent) {
      try {
        await dispatchNotification({
          uid:     result.booking.guestUid,
          type:    "booking_cancelled",
          title:   "Host cancelled your booking",
          message: `The host cancelled ${result.booking.venueName}. Under the policy the host owes you ₹${result.refundDueAmount.toLocaleString("en-IN")} back. The host has not reported sending it. Citiviser does not send or verify refunds; contact the host, then support if it is not resolved.`,
          link:    "/guest",
        });
      } catch (err: unknown) { console.error("Notification failed:", err); }
    }

    revalidatePath("/host/bookings");
    revalidatePath("/guest");
    return { success: true, data: { refundDueAmount: result.refundDueAmount } };
  } catch (e: unknown) {
    return { success: false, error: toActionError(e, "Host cancellation failed.", "booking.hostCancel") };
  }
}

// ── 6c. HOST REPORTS A REFUND SENT ───────────────────────────────────────────
// Only the booking host can report this. It records the host's statement, not
// a verified transfer. The booking stays `cancelled`; the UI says "Refund
// reported by host" and never "Refunded".
export async function hostReportRefund(formData: FormData): Promise<ActionResult<{ reportedAmount: number }>> {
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
  const amount = Number(formData.get("amount")?.toString() || "");
  if (!bookingId) return { success: false, error: "Missing required fields." };
  if (!Number.isFinite(amount) || amount <= 0) {
    return { success: false, error: "A reported refund must be more than ₹0." };
  }
  // Refuse personal or payment data before any database work. The repository
  // repeats this check, so a direct caller cannot bypass it.
  const noteCheck = checkRefundNote(formData.get("note")?.toString());
  if (!noteCheck.ok) return { success: false, error: noteCheck.error };

  try {
    await reportBookingRefund(bookingId, amount, {
      actor: { uid: caller.uid, email: caller.email ?? undefined },
      reason: "Host reported a refund as sent",
      note: noteCheck.note ?? undefined,
    });

    const booking = await getDb()
      .select({ guestUid: bookings.guestUid, venueName: bookings.venueName })
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .limit(1);
    if (booking.length > 0) {
      try {
        await dispatchNotification({
          uid:     booking[0].guestUid,
          type:    "general",
          title:   "Host reports a refund sent",
          message: `The host reported sending ₹${amount.toLocaleString("en-IN")} back for ${booking[0].venueName}. Citiviser has not verified this transfer. Check your bank or UPI app, then contact the host if it is missing.`,
          link:    "/guest",
        });
      } catch (err: unknown) { console.error("Notification failed:", err); }
    }

    revalidatePath("/host/bookings");
    revalidatePath("/guest");
    return { success: true, data: { reportedAmount: amount } };
  } catch (e: unknown) {
    // Refund-report refusals are written for the host to read (wrong owner,
    // partial-report conflict, amount above the advance).
    if (e instanceof BookingPolicyError) return { success: false, error: e.message };
    return { success: false, error: toActionError(e, "Refund report failed.", "booking.reportRefund") };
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
  // Attestation: the host states they checked their own bank statement. It is
  // recorded in the audit row, not stored as a separate claim on the booking.
  const statementChecked = formData.get("statementChecked")?.toString() === "true";
  if (!statementChecked) {
    return { success: false, error: "Confirm that you checked your own bank statement and can see this transfer." };
  }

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
        .select({ id: venues.id, ownerUid: venues.ownerUid })
        .from(venues)
        .where(eq(venues.id, pointer.venueId))
        .limit(1)
        .for("update");
      if (venueRows.length === 0) throw new ActionError("Booking venue not found.");
      const venue = venueRows[0];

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
      // The booking stores the UPI destination at submission time. If a claim
      // changed the live owner, neither party can safely verify that transfer
      // against the other party's bank statement. Fail closed.
      if (venue.ownerUid !== booking.ownerUid) {
        throw new ActionError("Venue ownership changed after payment was submitted. Contact support before confirming.");
      }
      if (booking.status === "confirmed" && booking.utrVerified) {
        return { ...booking, idempotent: true as const };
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
      // The audit row records who confirmed and the kind of evidence they
      // used. No bank data is stored: the host checked their own statement.
      await auditTx(tx, {
        actor: { uid: caller.uid, email: caller.email ?? undefined },
        action: "booking.confirm",
        target: { type: "booking", id: bookingId },
        metadata: { evidence: "host_bank_statement", utrVerified: true },
      });
      return { ...booking, idempotent: false as const };
    });

    // A network retry after a committed confirmation returns success without
    // a second audit row or notification.
    if (result.idempotent) {
      revalidatePath("/host/bookings");
      revalidatePath("/guest");
      return { success: true };
    }

    try {
      await dispatchNotification({
        uid:     result.guestUid,
        type:    "booking_confirmed",
        title:   "Booking confirmed! 🎉",
        message: result.checkoutDate && result.nights
          ? `The host confirmed your advance for ${result.venueName}: ${formatStayRange({ checkIn: result.eventDate, checkOut: result.checkoutDate, nights: result.nights })}. See you there!`
          : `The host confirmed your advance for ${result.venueName} on ${result.eventDate}. See you there!`,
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
  // For a stay the server computes the total from the nightly rate and fees;
  // a client-supplied total is only accepted when it matches exactly.
  hostQuoteAmount: z.coerce.number().finite().min(0).max(10000000).optional(),
  hostQuote:       z.string().trim().max(2000).optional(),
  timeSlot:        z.string().trim().max(40).optional(),
  // Quote terms. The unit is never inferred from the amount.
  quoteUnit:       z.enum(["night", "stay", "event", "hour"]).optional(),
  nightlyRate:     z.coerce.number().finite().min(0).max(10000000).optional(),
  fees:            z.coerce.number().finite().min(0).max(10000000).optional(),
  taxesIncluded:   z.enum(["true", "false"]).optional(),
  taxesNote:       z.string().trim().max(300).optional(),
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
    hostQuoteAmount: formData.get("hostQuoteAmount")?.toString() || undefined,
    hostQuote: formData.get("hostQuote")?.toString() || undefined,
    timeSlot: formData.get("timeSlot")?.toString() || undefined,
    quoteUnit: formData.get("quoteUnit")?.toString() || undefined,
    nightlyRate: formData.get("nightlyRate")?.toString() || undefined,
    fees: formData.get("fees")?.toString() || undefined,
    taxesIncluded: formData.get("taxesIncluded")?.toString() === "true" ? "true" : "false",
    taxesNote: formData.get("taxesNote")?.toString() || undefined,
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
      // ── Quote terms ────────────────────────────────────────────────────
      // A stay is priced per night, and the total is arithmetic the server
      // performs from the stored night count. An event keeps its single total.
      const isStay = lead.dateMode === "stay";
      let quoteAmount: number;
      let quoteNights: number | null = null;
      let nightlyRate: number | null = null;
      let quoteFees = 0;
      let quoteUnit: "night" | "stay" | "event" | "hour";

      if (isStay) {
        if (!lead.stayNights || !lead.stayCheckOut || lead.stayCheckIn !== lead.eventDate) {
          throw new ActionError("This stay inquiry has no valid date range. Ask the guest to submit a new request.");
        }
        if (data.quoteUnit && data.quoteUnit !== "night") {
          throw new ActionError("A stay quote must be priced per night.");
        }
        const terms = computeStayQuote({
          unit: "night",
          nightlyRate: data.nightlyRate,
          nights: lead.stayNights,
          fees: data.fees ?? 0,
        });
        if (!terms.ok) throw new ActionError(terms.error);
        if (terms.total < 500) throw new ActionError("Quote must be at least ₹500.");
        if (
          data.hostQuoteAmount !== undefined
          && Math.abs(data.hostQuoteAmount - terms.total) > 0.005
        ) {
          throw new ActionError(
            `The quote total must equal the nightly rate × ${terms.nights} nights plus mandatory fees (₹${terms.total.toLocaleString("en-IN")}).`,
          );
        }
        quoteAmount = terms.total;
        quoteNights = terms.nights;
        nightlyRate = terms.nightlyRate;
        quoteFees = terms.fees;
        quoteUnit = "night";
      } else {
        if (data.quoteUnit && data.quoteUnit !== "event") {
          throw new ActionError("An event listing is quoted per event, not per night.");
        }
        if (data.nightlyRate !== undefined && data.nightlyRate > 0) {
          throw new ActionError("A nightly rate applies only to stay listings.");
        }
        if ((data.fees ?? 0) > 0) {
          throw new ActionError("Mandatory fees apply only to per-night stay quotes.");
        }
        if (data.hostQuoteAmount === undefined) {
          throw new ActionError("Enter the total quote amount.");
        }
        if (data.hostQuoteAmount < 500) throw new ActionError("Quote must be at least ₹500.");
        quoteAmount = data.hostQuoteAmount;
        quoteUnit = "event";
      }

      if (lead.status === "quoted") {
        // A retry with the same commercial terms is the same write. Returning
        // success keeps a lost response from forcing the host to guess, and it
        // does not extend the original quote expiry.
        const sameAmount = Number(lead.hostQuoteAmount) === quoteAmount;
        const nextTimeSlot = data.timeSlot ?? lead.timeSlot ?? null;
        const sameTimeSlot = (lead.timeSlot ?? null) === nextTimeSlot;
        const sameNote = (data.hostQuote ?? null) === (lead.hostQuote ?? null);
        const sameTerms =
          (lead.quoteUnit ?? null) === quoteUnit
          && Number(lead.quoteNights ?? 0) === Number(quoteNights ?? 0)
          && Number(lead.quoteNightlyRate ?? 0) === Number(nightlyRate ?? 0)
          && Number(lead.quoteFees ?? 0) === Number(quoteFees)
          && lead.quoteTaxesIncluded === (data.taxesIncluded === "true")
          && (lead.quoteTaxesNote ?? null) === (data.taxesNote ?? null);
        if (sameAmount && sameTimeSlot && sameNote && sameTerms) {
          return {
            guestUid: lead.guestUid,
            venueId: lead.venueId,
            dateLabel: isStay ? "" : lead.eventDate,
            termsLabel: "",
            idempotent: true as const,
          };
        }
        throw new ActionError("A quote has already been sent for this inquiry. It cannot be changed while the guest can pay it.");
      }
      if (!["new", "pinged"].includes(lead.status)) {
        throw new ActionError(`Cannot quote a lead in "${lead.status}" state.`);
      }

      const now = new Date();
      // A stay quote cannot outlive check-in. The earlier of the standard
      // window and the start of the stay in India time wins.
      const expiresAt = isStay && lead.stayCheckIn
        ? quoteExpiryForStay(now.getTime(), lead.stayCheckIn)
        : new Date(now.getTime() + 48 * 60 * 60 * 1000);
      await tx.update(leads).set({
        status: "quoted",
        hostQuote: data.hostQuote ?? null,
        hostQuoteAmount: quoteAmount.toFixed(2),
        quoteUnit,
        quoteNights,
        quoteNightlyRate: nightlyRate === null ? null : nightlyRate.toFixed(2),
        quoteFees: quoteFees.toFixed(2),
        quoteTaxesIncluded: data.taxesIncluded === "true",
        quoteTaxesNote: data.taxesNote ?? null,
        timeSlot: data.timeSlot ?? lead.timeSlot,
        expiresAt,
        readByHost: true,
        updatedAt: now,
      }).where(eq(leads.id, data.leadId));

      await auditTx(tx, {
        actor: { uid: caller.uid, email: caller.email ?? undefined },
        action: "lead.quote",
        target: { type: "lead", id: data.leadId },
        metadata: {
          amount: quoteAmount.toFixed(2),
          unit: quoteUnit,
          nights: quoteNights,
          venueId: venue.id,
        },
      });

      return {
        guestUid: lead.guestUid,
        venueId: lead.venueId,
        dateLabel: isStay && lead.stayCheckOut && lead.stayNights
          ? formatStayRange({ checkIn: lead.eventDate, checkOut: lead.stayCheckOut, nights: lead.stayNights })
          : lead.eventDate,
        termsLabel: isStay && nightlyRate !== null
          ? `₹${nightlyRate.toLocaleString("en-IN")} per night × ${quoteNights} night${quoteNights === 1 ? "" : "s"}${quoteFees > 0 ? ` + ₹${quoteFees.toLocaleString("en-IN")} mandatory fees` : ""}${data.taxesIncluded === "true" ? ", taxes included" : ", taxes not included or unknown"}`
          : "",
        idempotent: false as const,
      };
    });

    if (result.idempotent) {
      revalidatePath("/host/bookings");
      return { success: true };
    }

    if (result.guestUid) {
      try {
        await dispatchNotification({
          uid: result.guestUid,
          type: "booking_created",
          title: "You've received a quote! 💬",
          message: `${result.termsLabel ? `${result.termsLabel}. ` : "The host has sent a quote. "}Your dates: ${result.dateLabel}. If you accept, payment is made directly to the host by UPI. The inquiry is not confirmed until the host confirms it.`,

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

// ── 10. COMPLETE BOOKING (guest or admin) ────────────────────────────────────
// `completed` needs a writer that does not invent money facts. Only the guest
// who owns a confirmed, host-verified booking may close it, and only after the
// event has ended in India time. An administrator may do the same. A retry is
// a no-op success.
const CompleteSchema = z.object({
  bookingId: z.string().trim().min(1, "Booking ID is required"),
});

export async function completeBooking(formData: FormData): Promise<ActionResult> {
  let caller;
  try {
    caller = await requireAuth();
  } catch (err: unknown) {
    return { success: false, error: toActionError(err, "Please sign in.", "booking.auth") };
  }

  const parsed = CompleteSchema.safeParse({ bookingId: formData.get("bookingId")?.toString() ?? "" });
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
  const { bookingId } = parsed.data;

  try {
    const rows = await getDb()
      .select({ guestUid: bookings.guestUid })
      .from(bookings)
      .where(and(eq(bookings.id, bookingId), isNull(bookings.deletedAt)))
      .limit(1);
    if (rows.length === 0) return { success: false, error: "Booking not found." };
    if (rows[0].guestUid !== caller.uid && !caller.isAdmin) {
      return { success: false, error: "Unauthorised action." };
    }

    const result = await completeBookingRecord(bookingId, {
      actor: { uid: caller.uid, email: caller.email ?? undefined },
      reason: caller.isAdmin ? "Completed by administrator" : "Event ended",
    });

    if (!result.idempotent) {
      try {
        await dispatchNotification({
          uid:     result.booking.ownerUid,
          type:    "booking_confirmed",
          title:   "Booking completed",
          message: result.booking.checkoutDate && result.booking.nights
            ? `The stay at ${result.booking.venueName} (${formatStayRange({ checkIn: result.booking.eventDate, checkOut: result.booking.checkoutDate, nights: result.booking.nights })}) is closed. Those nights are free again.`
            : `The booking for ${result.booking.venueName} on ${result.booking.eventDate} is closed. The date is free again.`,
          link:    "/host/bookings",
        });
      } catch (err: unknown) { console.error("Notification failed:", err); }
    }

    revalidatePath("/guest");
    revalidatePath("/host/bookings");
    revalidatePath("/admin");
    return { success: true };
  } catch (e: unknown) {
    if (e instanceof BookingPolicyError) return { success: false, error: e.message };
    return { success: false, error: toActionError(e, "Could not complete this booking.", "booking.complete") };
  }
}
