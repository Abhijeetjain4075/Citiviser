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
import { eq, and, inArray, isNull, sql, lt, gt } from "drizzle-orm";
import { z } from "zod";
import { Schemas } from "@/lib/validation";
import { dbAtomic, getDb } from "@/db/client";
import { venues, leads, bookings, utrLedger, auditLog } from "@/db/schema";
import { dispatchNotification } from "@/db/repo/notifications";
import { generateId } from "@/lib/id";
import { isValidUTR, canonicalUtr } from "@/lib/utils";
import { requireAuth } from "@/lib/auth";
import { getUserById } from "@/db/repo/users";
import { checkRateLimit } from "@/db/repo/rateLimit";
import type { ActionResult } from "@/types";
import { indiaLocalDateTimeToEpoch, guestCancellationRefundAmount } from "@/lib/bookingPolicy";
import { isVenuePubliclyBookable } from "@/lib/venuePublication";
import {
  emailBookingCancelled,
  emailBookingConfirmed,
  emailUtrReceived,
} from "@/lib/email";

// ── 1. SCHEMA VALIDATION ─────────────────────────────────────────────────────
const BookingSchema = z.object({
  venueId:         z.string().trim().min(1, "Venue ID is required"),
  guestName:       z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  guestEmail:      z.string().trim().email("Invalid email address").max(200),
  guestPhone:      Schemas.phoneIndia,
  eventDate:       z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date format"),
  timeSlot:        z.string().trim().min(1, "Time slot is required").max(40),
  guestCount:      z.coerce.number().int().min(1, "At least 1 guest required").max(100000),
  eventType:       z.string().trim().min(1, "Event type is required").max(60),
  specialRequests: z.string().trim().max(1000).optional(),
});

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
    return { success: false, error: err instanceof Error ? err.message : "Please sign in to submit your UTR." };
  }

  const raw = {
    leadId:  formData.get("leadId")?.toString() || "",
    venueId: formData.get("venueId")?.toString() || "",
    utr:     formData.get("utr")?.toString() || "",
  };

  const parsed = UTRSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  // Limit repeated UTR attempts per authenticated account. The durable ledger
  // prevents replaying a UTR; this separate limit prevents unlimited attempts
  // against the same or many leads. Fail closed if the limiter cannot be checked.
  const attemptLimit = await checkRateLimit({
    key: `utr:submit:${caller.uid}`,
    max: 5,
    windowMs: 60 * 60 * 1000,
    failClosed: true,
  });
  if (!attemptLimit.allowed) {
    return {
      success: false,
      error: attemptLimit.backendUnavailable
        ? "UTR submission is temporarily unavailable. Please retry shortly."
        : "Too many UTR attempts. Please try again later.",
    };
  }

  const { leadId, venueId } = parsed.data;
  // Canonical form: UTRs are case-insensitive identifiers. Storing raw input
  // let "abcd…12" and "ABCD…12" occupy two ledger keys, defeating the PK
  // replay guard. Normalize once, use everywhere below.
  const utr = canonicalUtr(parsed.data.utr);
  if (!isValidUTR(utr)) return { success: false, error: "UTR must be exactly 12 alphanumeric characters." };
  if (isFraudulentUTR(utr)) return { success: false, error: "Security Engine flagged this UTR as invalid. Please enter the real UTR from your bank app." };

  try {
    const result = await dbAtomic(async (tx) => {
      // A. Validate the lead with a row lock
      const leadRows = await tx.select().from(leads).where(eq(leads.id, leadId)).limit(1).for("update");
      if (leadRows.length === 0) throw new Error("Inquiry not found. It may have expired.");
      const lead = leadRows[0];

      if (lead.guestUid !== caller.uid) throw new Error("Unauthorised action.");
      if (!["quoted"].includes(lead.status)) {
        throw new Error("This inquiry is no longer accepting payments. Please raise a new request.");
      }
      if (!lead.hostQuoteAmount || Number(lead.hostQuoteAmount) <= 0) {
        throw new Error("Host quote is missing. Please wait for the host to send a quote.");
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
        throw new Error("This inquiry's event date has already passed. Please submit a new request.");
      }

      // B. Validate the venue (row lock serializes concurrent UTR submits)
      const venueRows = await tx.select().from(venues).where(eq(venues.id, venueId)).limit(1).for("update");
      if (venueRows.length === 0) throw new Error("Venue not found.");
      const venue = venueRows[0];
      if (venue.id !== lead.venueId) throw new Error("Venue does not match this inquiry.");
      if (!isVenuePubliclyBookable(venue)) {
        throw new Error("This venue is not currently approved for new payments. Please contact the host or choose another venue.");
      }
      if (!venue.hostUpiId) throw new Error("This venue cannot accept payments at this time. Please contact support.");
      // A quote belongs to the host who owned the listing when the inquiry
      // was created. If ownership changed since then, do not redirect money
      // to a different payout account under an old quote.
      // poka-yoke: never route an old quote to a new owner's UPI account.
      if (!venue.ownerUid || !lead.ownerUid || venue.ownerUid !== lead.ownerUid) {
        throw new Error("The listing's ownership changed after this inquiry. Please ask the guest to submit a new request.");
      }

      // C. Conflict check. Event venues use a date-level lock; stays use
      // half-open [check-in, check-out) overlap semantics. The database
      // migration independently enforces stay overlap under concurrency.
      // poka-yoke: a Stay booking without a valid half-open range must not reach payment.
      const isStay = venue.listingType === "Stay";
      if (isStay && (!lead.checkoutDate || lead.checkoutDate <= lead.eventDate)) {
        throw new Error("This stay inquiry has an invalid check-in/check-out range. Please submit a new request.");
      }

      const conflictWindow = isStay
        ? and(
            eq(bookings.listingType, "Stay"),
            lt(bookings.eventDate, lead.checkoutDate!),
            gt(bookings.checkoutDate, lead.eventDate),
          )
        : and(
            eq(bookings.listingType, "Venue"),
            eq(bookings.eventDate, lead.eventDate),
          );

      const conflict = await tx
        .select({ id: bookings.id })
        .from(bookings)
        .where(and(
          eq(bookings.venueId, venueId),
          conflictWindow,
          inArray(bookings.status, ["slot_locked", "utr_submitted", "confirmed"]),
          isNull(bookings.deletedAt),
        ))
        .limit(1);
      if (conflict.length > 0) {
        throw new Error("This slot was just booked by another guest. Please contact the venue for an alternate date.");
      }

      // D. UTR replay protection — ledger row is locked FOR UPDATE so two
      //    concurrent submits with the same UTR serialize; the second sees
      //    the committed row and is rejected. (Also backed by the PK.)
      const utrRows = await tx.select().from(utrLedger).where(eq(utrLedger.utr, utr)).limit(1).for("update");
      if (utrRows.length > 0) throw new Error("This UTR has already been used. Please verify your transaction history.");

      // E. Create the booking
      const advancePct     = 20;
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
        listingType:       venue.listingType === "Stay" ? "Stay" : "Venue",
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
        checkoutDate:      lead.checkoutDate ?? null,
        timeSlot:          lead.timeSlot?.trim() || "TBD",
        guestCount:        lead.guestCount,
        eventType:         lead.eventType,
        specialRequests:   null,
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

      // F. Update lead to pending_utr
      await tx.update(leads).set({ status: "pending_utr", updatedAt: now }).where(eq(leads.id, leadId));

      // G. Lock the UTR in the ledger
      await tx.insert(utrLedger).values({ utr, bookingId, leadId, guestUid: caller.uid, submittedAt: now });
      // Booking, UTR ledger and audit evidence share one transaction. If the
      // audit write fails, none of the financial-state mutation is committed.
      await tx.insert(auditLog).values({
        id: generateId("audit"),
        actorUid: caller.uid,
        actorEmail: caller.email,
        action: "booking.utr_submit",
        targetType: "booking",
        targetId: bookingId,
        metadata: { leadId, venueId, paymentVerified: false },
      });

      return {
        expired: false as const,
        bookingId,
        ownerUid:  venue.ownerUid ?? "",
        ownerEmail: venue.ownerEmail ?? "",
        ownerName: venue.ownerName ?? "Host",
        guestUid:  caller.uid,
        venueName: venue.propertyName,
        guestName: lead.guestName,
        eventDate: lead.eventDate,
        totalAmount,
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

    // Transactional email is post-commit and non-blocking. Missing Resend
    // configuration/provider failure is logged by lib/email and never alters
    // the booking/UTR state.
    try {
      await emailUtrReceived({
        to: result.ownerEmail,
        ownerName: result.ownerName,
        guestName: result.guestName,
        venueName: result.venueName,
        eventDate: result.eventDate,
        utr: result.utr,
        totalAmount: result.totalAmount,
      });
    } catch (err) {
      console.error("[email] UTR receipt notification failed:", err instanceof Error ? err.name : "UnknownError");
    }

    revalidatePath("/guest");
    revalidatePath("/host/bookings");
    return { success: true };
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message : "UTR submission failed." };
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
    return { success: false, error: err instanceof Error ? err.message : "Please sign in." };
  }
  if (!caller.isHost && !caller.isAdmin) {
    return { success: false, error: "Host access required." };
  }

  const bookingId = formData.get("bookingId")?.toString() || "";
  const reason    = (formData.get("reason")?.toString() || "Host rejected the UTR").slice(0, 300);
  if (!bookingId) return { success: false, error: "Missing required fields." };

  try {
    const actionLimit = await checkRateLimit({
      key: "booking:reject:" + caller.uid,
      max: 30,
      windowMs: 60 * 60 * 1000,
      failClosed: true,
    });
    if (!actionLimit.allowed) {
      return {
        success: false,
        error: actionLimit.backendUnavailable
          ? "UTR rejection is temporarily unavailable. Please retry shortly."
          : "Too many booking-rejection attempts. Please try again later.",
      };
    }

    const result = await dbAtomic(async (tx) => {
      const rows = await tx.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1).for("update");
      if (rows.length === 0) throw new Error("Booking not found.");
      const booking = rows[0];

      if (booking.ownerUid !== caller.uid) {
        throw new Error("Unauthorized. You do not own this venue's booking.");
      }
      if (booking.status !== "utr_submitted") {
        throw new Error(`Cannot reject a booking in "${booking.status}" state.`);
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

      await tx.insert(auditLog).values({
        id: generateId("audit"),
        actorUid: caller.uid,
        actorEmail: caller.email,
        action: "booking.reject",
        targetType: "booking",
        targetId: bookingId,
        metadata: { reasonProvided: Boolean(reason.trim()), utrRejected: true },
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
    console.error("hostRejectBooking Error:", e);
    return { success: false, error: e instanceof Error ? e.message : "Failed to reject UTR." };
  }
}

// ── 6. CANCEL BOOKING (guest side) ───────────────────────────────────────────
export async function cancelBooking(formData: FormData): Promise<ActionResult<{ refundAmount: number; paymentVerified: boolean; payee: string | null; note: string }>> {
  let caller;
  try {
    caller = await requireAuth();
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : "Please sign in." };
  }

  const bookingId = formData.get("bookingId")?.toString() || "";
  const reason    = (formData.get("reason")?.toString() || "Cancelled by guest").slice(0, 300);
  if (!bookingId) return { success: false, error: "Missing required fields." };

  try {
    const actionLimit = await checkRateLimit({
      key: "booking:cancel:" + caller.uid,
      max: 10,
      windowMs: 60 * 60 * 1000,
      failClosed: true,
    });
    if (!actionLimit.allowed) {
      return {
        success: false,
        error: actionLimit.backendUnavailable
          ? "Cancellation is temporarily unavailable. Please retry shortly."
          : "Too many cancellation attempts. Please try again later.",
      };
    }

    const result = await dbAtomic(async (tx) => {
      const rows = await tx.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1).for("update");
      if (rows.length === 0) throw new Error("Booking not found.");
      const booking = rows[0];

      if (booking.guestUid !== caller.uid) throw new Error("Unauthorised action.");
      if (["completed", "cancelled", "refunded"].includes(booking.status)) {
        throw new Error("Cannot cancel a booking in this state.");
      }

      // Refund tiers apply to the advance. Stored times are India-local; for
      // date-only lead bookings the established policy uses 23:59 IST.
      const paymentVerified = booking.utrVerified === true;
      const refundAmount = paymentVerified ? guestCancellationRefundAmount(
        Number(booking.advanceAmount), booking.eventDate, booking.timeSlot, Date.now(),
      ) : 0;
      if (refundAmount === null) {
        throw new Error("The event date could not be validated. Contact support before cancelling this booking.");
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

      await tx.insert(auditLog).values({
        id: generateId("audit"),
        actorUid: caller.uid,
        actorEmail: caller.email,
        action: "booking.cancel",
        targetType: "booking",
        targetId: bookingId,
        metadata: {
          refundAmount,
          paymentVerified,
          refundSettlement: "host_off_platform",
          reasonProvided: Boolean(reason.trim()),
        },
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

    try {
      await emailBookingCancelled({
        to: result.ownerEmail,
        ownerName: result.hostName ?? "Host",
        guestName: result.guestName,
        venueName: result.venueName,
        eventDate: result.eventDate,
        reason,
      });
    } catch (err) {
      console.error("[email] booking cancellation notification failed:", err instanceof Error ? err.name : "UnknownError");
    }

    revalidatePath("/guest");
    revalidatePath("/host/bookings");
    return { success: true, data: { refundAmount: result.refundAmount, paymentVerified: result.paymentVerified, payee: result.hostPhone, note: "Any policy refund is settled off-platform by the host. Citiviser does not send or verify the refund." } };
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message: "Cancellation failed." };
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
    return { success: false, error: err instanceof Error ? err.message : "Please sign in." };
  }
  if (!caller.isHost && !caller.isAdmin) {
    return { success: false, error: "Host access required." };
  }

  const bookingId = formData.get("bookingId")?.toString() || "";
  if (!bookingId) return { success: false, error: "Missing required security parameters." };

  try {
    const actionLimit = await checkRateLimit({
      key: "booking:confirm:" + caller.uid,
      max: 30,
      windowMs: 60 * 60 * 1000,
      failClosed: true,
    });
    if (!actionLimit.allowed) {
      return {
        success: false,
        error: actionLimit.backendUnavailable
          ? "Booking confirmation is temporarily unavailable. Please retry shortly."
          : "Too many booking-confirmation attempts. Please try again later.",
      };
    }

    const result = await dbAtomic(async (tx) => {
      const rows = await tx.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1).for("update");
      if (rows.length === 0) throw new Error("Booking not found.");
      const booking = rows[0];

      if (booking.ownerUid !== caller.uid) {
        throw new Error("Unauthorized. You do not own this venue's booking.");
      }
      if (booking.status !== "utr_submitted") {
        throw new Error(`Cannot confirm a booking in "${booking.status}" state.`);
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

      await tx.insert(auditLog).values({
        id: generateId("audit"),
        actorUid: caller.uid,
        actorEmail: caller.email,
        action: "booking.confirm",
        targetType: "booking",
        targetId: bookingId,
        metadata: { fromStatus: "utr_submitted", toStatus: "confirmed", utrVerified: true },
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

    try {
      await emailBookingConfirmed({
        to: result.guestEmail,
        guestName: result.guestName,
        venueName: result.venueName,
        eventDate: result.eventDate,
        timeSlot: result.timeSlot,
        totalAmount: Number(result.totalAmount),
        bookingId: result.id,
      });
    } catch (err) {
      console.error("[email] booking confirmation notification failed:", err instanceof Error ? err.name : "UnknownError");
    }

    revalidatePath("/host/bookings");
    revalidatePath("/guest");
    return { success: true };
  } catch (e: unknown) {
    console.error("Confirmation Error:", e);
    return { success: false, error: e instanceof Error ? e.message : "Failed to confirm booking. Please try again." };
  }
}

// ── 8. LEGACY ANONYMOUS LEAD LINK — FAIL CLOSED ───────────────────────────────
// New inquiries are created with a verified Supabase UID. Legacy anonymous
// rows do not carry a separate, verified ownership proof. Possession of a
// tracking URL is sufficient to view the minimum tracking projection, but is
// NOT sufficient to transfer the financial/booking identity to an account.
export async function linkAnonLeadToRealUser(formData: FormData): Promise<ActionResult> {
  let caller;
  try {
    caller = await requireAuth();
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : "Please sign in." };
  }

  if (!caller.email || !caller.emailVerified) {
    return { success: false, error: "A verified email address is required." };
  }

  const leadId = formData.get("leadId")?.toString().trim() || "";
  if (!leadId || leadId.length > 120) {
    return { success: false, error: "A valid inquiry reference is required." };
  }

  try {
    const linkLimit = await checkRateLimit({
      key: "lead:legacy-link:" + caller.uid,
      max: 10,
      windowMs: 60 * 60 * 1000,
      failClosed: true,
    });
    if (!linkLimit.allowed) {
      return {
        success: false,
        error: linkLimit.backendUnavailable
          ? "Inquiry linking is temporarily unavailable. Please retry shortly."
          : "Too many inquiry-link attempts. Please try again later.",
      };
    }

    const appUser = await getUserById(caller.uid);
    if (!appUser || appUser.deletedAt || (appUser.email && appUser.email.toLowerCase() !== caller.email.toLowerCase())) {
      return { success: false, error: "Your account profile needs secure verification before it can link an inquiry. Contact Citiviser support." };
    }

    const leadRows = await getDb()
      .select({ guestUid: leads.guestUid, deletedAt: leads.deletedAt })
      .from(leads)
      .where(eq(leads.id, leadId))
      .limit(1);
    const lead = leadRows[0];
    if (!lead || lead.deletedAt) {
      return { success: false, error: "Inquiry not found." };
    }
    if (lead.guestUid === caller.uid) {
      return { success: true }; // Already linked by the authoritative flow.
    }
    if (lead.guestUid === null) {
      return {
        success: false,
        error: "This older inquiry was created without a verified account. It cannot be securely transferred using its tracking link. Please sign in and submit a new inquiry.",
      };
    }
    return { success: false, error: "This inquiry already belongs to another account." };
  } catch {
    return { success: false, error: "Could not verify inquiry ownership. Please try again." };
  }
}

// ── 9. HOST QUOTE SUBMISSION (was client-side Firestore updateDoc) ───────────
// SECURITY: the quote page previously wrote the quote directly to Firestore
// from the browser with no ownership check. Identity + ownership are now
// verified server-side inside one atomic transaction.
const QuoteSchema = z.object({
  leadId:          z.string().trim().min(1).max(120),
  hostQuoteAmount: z.coerce.number().min(500, "Quote must be at least ₹500").max(10000000),
  hostQuote:       z.string().trim().max(2000).optional(),
  timeSlot:        z.string().trim().max(40).optional(),
});

export async function submitQuote(formData: FormData): Promise<ActionResult> {
  let caller;
  try {
    caller = await requireAuth();
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : "Please sign in to quote." };
  }

  if (!caller.isHost && !caller.isAdmin) {
    return { success: false, error: "Host access required." };
  }

  if (!caller.email || !caller.emailVerified) {
    return { success: false, error: "A verified email address is required to submit a quote." };
  }
  const appUser = await getUserById(caller.uid);
  if (!appUser || appUser.deletedAt || (appUser.email && appUser.email.toLowerCase() !== caller.email.toLowerCase())) {
    return { success: false, error: "Your account profile needs secure verification before it can manage bookings. Contact Citiviser support." };
  }

  const raw = {
    leadId:          formData.get("leadId")?.toString() || "",
    hostQuoteAmount: formData.get("hostQuoteAmount"),
    hostQuote:       formData.get("hostQuote")?.toString() || undefined,
    timeSlot:        formData.get("timeSlot")?.toString() || undefined,
  };
  const parsed = QuoteSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
  const data = parsed.data;

  try {
    const actionLimit = await checkRateLimit({
      key: "quote:submit:" + caller.uid,
      max: 30,
      windowMs: 60 * 60 * 1000,
      failClosed: true,
    });
    if (!actionLimit.allowed) {
      return {
        success: false,
        error: actionLimit.backendUnavailable
          ? "Quote submission is temporarily unavailable. Please retry shortly."
          : "Too many quote submissions. Please try again later.",
      };
    }

    const result = await dbAtomic(async (tx) => {
      const leadRows = await tx.select().from(leads).where(eq(leads.id, data.leadId)).limit(1).for("update");
      if (leadRows.length === 0) throw new Error("Lead not found.");
      const lead = leadRows[0];

      const venueRows = await tx.select().from(venues).where(eq(venues.id, lead.venueId)).limit(1).for("update");
      if (venueRows.length === 0) throw new Error("Venue not found.");
      const venue = venueRows[0];

      // Quote submission is deliberately NOT a venue-claim mechanism.
      // Ownership must be completed by claimVenue, which applies the
      // claimability check, active-booking guard, rate limit and moderation.
      if (venue.deletedAt || venue.status !== "published") {
        throw new Error("This listing is not approved and published for quote requests.");
      }
      if (!venue.ownerUid || venue.ownerUid !== caller.uid || lead.ownerUid !== caller.uid) {
        throw new Error("Only the approved owner assigned to this inquiry can submit a quote. Ownership changes require a new inquiry.");
      }
      if (!lead.guestUid) {
        throw new Error("This legacy inquiry has no verified guest account and cannot proceed to payment. Ask the guest to sign in and submit a new inquiry.");
      }

      if (!["new", "pinged"].includes(lead.status)) {
        throw new Error("Cannot quote a lead in " + lead.status + " state.");
      }

      const now = new Date();
      // poka-yoke: enforce the initial host-response deadline in the locked
      // database transaction; a client timer cannot make an old lead quoteable.
      const leadExpiryMs = lead.expiresAt
        ? (lead.expiresAt instanceof Date ? lead.expiresAt.getTime() : new Date(lead.expiresAt).getTime())
        : lead.createdAt.getTime() + 24 * 60 * 60 * 1000;
      if (!Number.isFinite(leadExpiryMs) || now.getTime() > leadExpiryMs) {
        await tx.update(leads).set({ status: "expired", updatedAt: now }).where(eq(leads.id, data.leadId));
        return { expired: true as const };
      }

      const expiresAt = new Date(now.getTime() + 48 * 60 * 60 * 1000);

      await tx.update(leads).set({
        status:          "quoted",
        hostQuote:       data.hostQuote ?? null,
        hostQuoteAmount: String(data.hostQuoteAmount),
        timeSlot:        data.timeSlot ?? lead.timeSlot,
        expiresAt,
        readByHost:      true,
        updatedAt:       now,
      }).where(eq(leads.id, data.leadId));

      await tx.insert(auditLog).values({
        id: generateId("audit"),
        actorUid: caller.uid,
        actorEmail: caller.email,
        action: "lead.quote",
        targetType: "lead",
        targetId: data.leadId,
        metadata: { amount: String(data.hostQuoteAmount), venueId: venue.id },
      });

      return { expired: false as const, guestUid: lead.guestUid, venueId: lead.venueId };
    });

    if (result.expired) {
      revalidatePath("/host/bookings");
      return { success: false, error: "This inquiry has expired. Ask the guest to submit a new request." };
    }

    // Notify the guest that their quote is ready (post-commit)
    if (result.guestUid) {
      try {
        await dispatchNotification({
          uid:     result.guestUid,
          type:    "booking_created",
          title:   "You've received a quote! 💬",
          message: "The host has sent a quote. Review the terms; if you accept, payment is made directly to the host by UPI. The inquiry is not confirmed until the host confirms it.",
          link:    `/track/${data.leadId}`,
        });
      } catch (err: unknown) { console.error("Notification failed:", err); }
    }

    revalidatePath("/host/bookings");
    return { success: true };
  } catch (e: unknown) {
    console.error("submitQuote Error:", e);
    return { success: false, error: e instanceof Error ? e.message : "Failed to submit quote." };
  }
}
