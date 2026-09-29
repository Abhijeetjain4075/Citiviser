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
import { Schemas } from "@/lib/validation";
import { dbAtomic, getDb } from "@/db/client";
import { venues, leads, bookings, utrLedger } from "@/db/schema";
import { dispatchNotification } from "@/db/repo/notifications";
import { generateId } from "@/lib/id";
import { isValidUTR, canonicalUtr } from "@/lib/utils";
import { requireAuth } from "@/lib/auth";
import type { ActionResult } from "@/types";
import { audit } from "@/lib/audit";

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

// ── 2. CREATE BOOKING (direct flow) ───────────────────────────────────────────
export async function createBooking(formData: FormData): Promise<ActionResult<{ bookingId: string }>> {
  // SECURITY: derive guest identity from the verified session. The client
  // never supplies guestUid — a forged value was previously able to create
  // bookings owned by another user.
  let caller;
  try {
    caller = await requireAuth();
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : "Please sign in to book." };
  }

  const raw = {
    venueId:         formData.get("venueId")?.toString() || "",
    guestName:       formData.get("guestName")?.toString() || "",
    guestEmail:      formData.get("guestEmail")?.toString() || caller.email || "",
    guestPhone:      formData.get("guestPhone")?.toString() || "",
    eventDate:       formData.get("eventDate")?.toString() || "",
    timeSlot:        formData.get("timeSlot")?.toString() || "",
    guestCount:      formData.get("guestCount"),
    eventType:       formData.get("eventType")?.toString() || "",
    specialRequests: formData.get("specialRequests")?.toString() || undefined,
  };

  const parsed = BookingSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
  const data = parsed.data;

  try {
    const result = await dbAtomic(async (tx) => {
      // Load venue with a row lock so concurrent check-then-insert
      // sequences serialize on the same venue row.
      const venueRows = await tx
        .select()
        .from(venues)
        .where(eq(venues.id, data.venueId))
        .limit(1)
        .for("update");
      if (venueRows.length === 0) throw new Error("Venue not found.");
      const venue = venueRows[0];

      if (venue.status !== "published") throw new Error("Venue is not currently available for booking.");
      if (!venue.ownerUid) throw new Error("Venue is not currently owned and cannot accept bookings.");
      if (!venue.hostUpiId) throw new Error("This venue cannot accept bookings at this time (Missing Payment Gateway).");

      // Validate eventDate (≥24h in the future, UTC calendar semantics)
      const eventDateMs = new Date(`${data.eventDate}T00:00:00Z`).getTime();
      if (isNaN(eventDateMs)) throw new Error("Invalid event date.");
      if (eventDateMs < Date.now() + 24 * 60 * 60 * 1000) {
        throw new Error("Event date must be at least 1 day in the future.");
      }

      // Validate capacity
      const minCap = venue.minGuestCapacity ?? 0;
      const maxCap = venue.maxGuestCapacity ?? Number.POSITIVE_INFINITY;
      if (data.guestCount < minCap || data.guestCount > maxCap) {
        throw new Error(
          minCap === maxCap
            ? `This venue accommodates exactly ${maxCap} guests. Please adjust your guest count.`
            : `This venue accommodates ${minCap}–${maxCap} guests. Please adjust your guest count.`
        );
      }

      // Conflict check — same venue + same date+slot + active booking.
      // The row lock on venues serializes concurrent creators; the unique
      // partial index (migration 0003) is the final database-level guard.
      const conflict = await tx
        .select({ id: bookings.id })
        .from(bookings)
        .where(and(
          eq(bookings.venueId, data.venueId),
          eq(bookings.eventDate, data.eventDate),
          eq(bookings.timeSlot, data.timeSlot),
          inArray(bookings.status, ["slot_locked", "utr_submitted", "confirmed"]),
          isNull(bookings.deletedAt),
        ))
        .limit(1);
      if (conflict.length > 0) throw new Error("This slot is already booked. Please choose a different date or time.");

      const advancePct: number = 20;
      const totalAmount   = Number(venue.price);
      // Incomplete/legacy rows carry price 0 — a booking at total 0 would
      // confirm a free stay with a ₹0 advance. Reject; the host must set a price.
      if (!Number.isFinite(totalAmount) || totalAmount < 500) {
        throw new Error("This venue has not set a bookable price yet. Please contact the host.");
      }
      const advanceAmount = Math.round(totalAmount * advancePct / 100);
      const balanceAmount = totalAmount - advanceAmount;
      const now = new Date();
      const bookingId = generateId("book");

      await tx.insert(bookings).values({
        id:                bookingId,
        venueId:           data.venueId,
        venueSlug:         venue.slug,
        venueName:         venue.propertyName,
        venueCity:         venue.city,
        venueImage:        venue.coverImage,
        leadId:            null,
        ownerUid:          venue.ownerUid,
        ownerEmail:        venue.ownerEmail ?? "",
        hostName:          venue.ownerName,
        hostPhone:         venue.ownerPhone,
        hostUpiId:         venue.hostUpiId,
        guestUid:          caller.uid,          // ← verified identity, not client input
        guestName:         data.guestName,
        guestEmail:        data.guestEmail,
        guestPhone:        data.guestPhone,
        eventDate:         data.eventDate,
        timeSlot:          data.timeSlot,
        guestCount:        data.guestCount,
        eventType:         data.eventType,
        specialRequests:   data.specialRequests ?? null,
        totalAmount:       String(totalAmount),
        advancePercentage: advancePct,
        advanceAmount:     String(advanceAmount),
        balanceAmount:     String(balanceAmount),
        platformFee:       0,
        utrVerified:       false,
        status:            "slot_locked",
        createdAt:         now,
        updatedAt:         now,
      });

      return {
        bookingId,
        ownerUid:  venue.ownerUid ?? "",
        venueName: venue.propertyName,
        guestName: data.guestName,
        eventDate: data.eventDate,
        guestPhone: data.guestPhone,
      };
    });

    // Best-effort host notification (after commit — never corrupts the tx)
    try {
      await dispatchNotification({
        uid:     result.ownerUid,
        type:    "booking_created",
        title:   "New booking request",
        message: `${result.guestName} locked a slot for ${result.venueName} on ${result.eventDate}. Awaiting UTR.`,
        link:    "/host/bookings",
      });
    } catch (err: unknown) { console.error("Notification failed:", err); }

    await audit({ actor: { uid: caller.uid, email: caller.email ?? undefined }, action: "booking.create", target: { type: "booking", id: result.bookingId } });
    return { success: true, data: { bookingId: result.bookingId } };
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message : "Booking initialization failed." };
  }
}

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

      // Enforce lead expiry
      if (lead.expiresAt) {
        const expiresAtMs = lead.expiresAt instanceof Date ? lead.expiresAt.getTime() : new Date(lead.expiresAt).getTime();
        if (Date.now() > expiresAtMs) {
          await tx.update(leads).set({ status: "expired", updatedAt: new Date() }).where(eq(leads.id, leadId));
          throw new Error("This inquiry has expired. Please submit a new request.");
        }
      }

      // Enforce event date is at least 1 day out
      const eventDateMs = new Date(`${lead.eventDate}T00:00:00Z`).getTime();
      if (isNaN(eventDateMs) || eventDateMs < Date.now() + 24 * 60 * 60 * 1000) {
        throw new Error("This inquiry's event date has already passed. Please submit a new request.");
      }

      // B. Validate the venue (row lock serializes concurrent UTR submits)
      const venueRows = await tx.select().from(venues).where(eq(venues.id, venueId)).limit(1).for("update");
      if (venueRows.length === 0) throw new Error("Venue not found.");
      const venue = venueRows[0];
      if (venue.id !== lead.venueId) throw new Error("Venue does not match this inquiry.");
      if (!venue.hostUpiId) throw new Error("This venue cannot accept payments at this time. Please contact support.");
      // Ownerless-but-published venues have nobody to receive the UPI
      // advance — fail with an honest message instead of a cryptic FK error.
      if (!venue.ownerUid) throw new Error("This venue is not accepting payments yet. Please contact support.");

      // C. Conflict check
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
        timeSlot:          "TBD",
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

      return {
        bookingId,
        ownerUid:  venue.ownerUid ?? "",
        guestUid:  caller.uid,
        venueName: venue.propertyName,
        guestName: lead.guestName,
        eventDate: lead.eventDate,
        utr,
      };
    });

    // H. Notify both parties (post-commit, best-effort)
    try {
      await Promise.all([
        dispatchNotification({
          uid:     result.ownerUid,
          type:    "booking_created",
          title:   "Payment received — please verify! 💰",
          message: `UTR ${result.utr} submitted by ${result.guestName} for ${result.venueName} on ${result.eventDate}. Check your bank and confirm.`,
          link:    "/host/bookings",
        }),
        dispatchNotification({
          uid:     result.guestUid,
          type:    "booking_created",
          title:   "UTR submitted — awaiting host confirmation ⏳",
          message: `Your payment UTR for ${result.venueName} on ${result.eventDate} has been received. The host will confirm within 2 hours.`,
          link:    "/guest",
        }),
      ]);
    } catch (err: unknown) { console.error("Notification failed:", err); }

    await audit({ actor: { uid: caller.uid, email: caller.email ?? undefined }, action: "booking.utr_submit", target: { type: "booking", id: result.bookingId } });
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

  const bookingId = formData.get("bookingId")?.toString() || "";
  const reason    = (formData.get("reason")?.toString() || "Host rejected the UTR").slice(0, 300);
  if (!bookingId) return { success: false, error: "Missing required fields." };

  try {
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
        message: `The host couldn't verify your UTR for ${result.venueName} on ${result.eventDate}. The slot is now released. Contact support if you believe this is an error.`,
        link:    "/guest",
      });
    } catch (err: unknown) { console.error("Notification failed:", err); }

    await audit({ actor: { uid: caller.uid, email: caller.email ?? undefined }, action: "booking.reject", target: { type: "booking", id: bookingId }, metadata: { reason } });
    revalidatePath("/host/bookings");
    revalidatePath("/guest");
    return { success: true };
  } catch (e: unknown) {
    console.error("hostRejectBooking Error:", e);
    return { success: false, error: e instanceof Error ? e.message : "Failed to reject UTR." };
  }
}

// ── 6. CANCEL BOOKING (guest side) ───────────────────────────────────────────
export async function cancelBooking(formData: FormData): Promise<ActionResult<{ refundAmount: number; payee: string | null; note: string }>> {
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
    const result = await dbAtomic(async (tx) => {
      const rows = await tx.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1).for("update");
      if (rows.length === 0) throw new Error("Booking not found.");
      const booking = rows[0];

      if (booking.guestUid !== caller.uid) throw new Error("Unauthorised action.");
      if (["completed", "cancelled", "refunded"].includes(booking.status)) {
        throw new Error("Cannot cancel a booking in this state.");
      }

      // Refund tiers on the 20% advance (host-held funds; platform fee = 0).
      // TBD timeSlot counts as same-day 23:59 (no refund tier).
      const timeSlotForParse = (booking.timeSlot === "TBD" || !booking.timeSlot) ? "23:59" : booking.timeSlot;
      const eventDateMs = new Date(`${booking.eventDate}T${timeSlotForParse}:00Z`).getTime();
      const hoursToEvent = (eventDateMs - Date.now()) / 3600000;

      const advanceAmount = Number(booking.advanceAmount);
      let refundAmount = 0;
      if (hoursToEvent >= 72)      refundAmount = Math.round(advanceAmount * 0.5);
      else if (hoursToEvent >= 24) refundAmount = Math.round(advanceAmount * 0.25);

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

      return { ...booking, refundAmount };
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

    await audit({ actor: { uid: caller.uid, email: caller.email ?? undefined }, action: "booking.cancel", target: { type: "booking", id: bookingId } });
    revalidatePath("/guest");
    revalidatePath("/host/bookings");
    return { success: true, data: { refundAmount: result.refundAmount, payee: result.hostPhone, note: "Refund is settled off-platform directly by the host via UPI. Contact the host on the number shown." } };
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

  const bookingId = formData.get("bookingId")?.toString() || "";
  if (!bookingId) return { success: false, error: "Missing required security parameters." };

  try {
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

      await audit({ actor: { uid: caller.uid, email: caller.email ?? undefined }, action: "booking.confirm", target: { type: "booking", id: bookingId } });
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
    console.error("Confirmation Error:", e);
    return { success: false, error: e instanceof Error ? e.message : "Failed to confirm booking. Please try again." };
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
    return { success: false, error: err instanceof Error ? err.message : "Please sign in." };
  }

  const leadId = formData.get("leadId")?.toString() || "";
  const phone  = (formData.get("phone")?.toString() || "").replace(/\D/g, "").slice(0, 10);
  if (!leadId) return { success: false, error: "Missing required fields." };

  try {
    await dbAtomic(async (tx) => {
      const leadRows = await tx.select().from(leads).where(eq(leads.id, leadId)).limit(1).for("update");
      if (leadRows.length === 0) throw new Error("Lead not found.");
      const lead = leadRows[0];

      // Capability check: anonymous leads are claimable via their secret
      // leadId; already-owned leads re-link only for their owner.
      if (lead.guestUid !== null && lead.guestUid !== caller.uid) {
        throw new Error("Unauthorised — this inquiry already belongs to another account.");
      }
      if (lead.guestUid === caller.uid) return; // idempotent no-op
      if (["accepted", "rejected", "archived"].includes(lead.status)) {
        throw new Error("Lead is already in a terminal state.");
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
    return { success: false, error: e instanceof Error ? e.message : "Lead link failed." };
  }
}

// ── 9. HOST QUOTE SUBMISSION (was client-side Firestore updateDoc) ───────────
// SECURITY: the quote page previously wrote the quote directly to Firestore
// from the browser with no ownership check. Identity + ownership are now
// verified server-side inside one atomic transaction.
const QuoteSchema = z.object({
  leadId:          z.string().trim().min(1),
  hostQuoteAmount: z.coerce.number().min(500, "Quote must be at least ₹500").max(10000000),
  hostQuote:       z.string().trim().max(2000).optional(),
  timeSlot:        z.string().trim().max(40).optional(),
  // Present only when claiming an unclaimed venue:
  ownerPhone:      Schemas.phoneIndia.optional(),
  upiId:           Schemas.upiId.optional(),
  coverImage:      z.string().trim().url().optional().or(z.literal("")),
  kycDocUrl:       z.string().trim().url().optional().or(z.literal("")),
});

export async function submitQuote(formData: FormData): Promise<ActionResult> {
  let caller;
  try {
    caller = await requireAuth();
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : "Please sign in to quote." };
  }

  const raw = {
    leadId:          formData.get("leadId")?.toString() || "",
    hostQuoteAmount: formData.get("hostQuoteAmount"),
    hostQuote:       formData.get("hostQuote")?.toString() || undefined,
    timeSlot:        formData.get("timeSlot")?.toString() || undefined,
    ownerPhone:      formData.get("ownerPhone")?.toString() || undefined,
    upiId:           formData.get("upiId")?.toString() || undefined,
    coverImage:      formData.get("coverImage")?.toString() || "",
    kycDocUrl:       formData.get("kycDocUrl")?.toString() || "",
  };
  const parsed = QuoteSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
  const data = parsed.data;

  // Claim hardening: any claim field requires both phone + UPI (strict Schemas above). Full claim gate enforced in-tx for unclaimed venues.
  const needsClaimData = !!data.ownerPhone || !!data.upiId || !!data.kycDocUrl;
  if (needsClaimData && (!data.ownerPhone || !data.upiId)) {
    return { success: false, error: "UPI ID and phone number are required to claim this venue." };
  }

  try {
    const result = await dbAtomic(async (tx) => {
      const leadRows = await tx.select().from(leads).where(eq(leads.id, data.leadId)).limit(1).for("update");
      if (leadRows.length === 0) throw new Error("Lead not found.");
      const lead = leadRows[0];

      const venueRows = await tx.select().from(venues).where(eq(venues.id, lead.venueId)).limit(1).for("update");
      if (venueRows.length === 0) throw new Error("Venue not found.");
      const venue = venueRows[0];

      // ── Authorization ──
      // Case 1: claimed venue → only the verified owner may quote.
      // Case 2: unclaimed venue → the caller CLAIMS it as part of quoting
      //   (identity from the session — replaces the legacy anonymous-OTP
      //   flow that wrote ownership straight from the browser).
      let claimedNow = false;
      if (venue.ownerUid === caller.uid) {
        // owner path
      } else if (!venue.ownerUid) {
        claimedNow = true;
      } else {
        throw new Error("Unauthorized. This inquiry is not for your venue.");
      }

      if (!["new", "pinged"].includes(lead.status)) {
        throw new Error(`Cannot quote a lead in "${lead.status}" state.`);
      }

      const now = new Date();
      const expiresAt = new Date(now.getTime() + 48 * 60 * 60 * 1000);

      if (claimedNow) {
        // Claim gate: unclaimed venues cannot be claimed without verified contact + payout ID.
        // Admin approval still required (status=pending); use adminResetVenueClaim for disputes.
        if (!data.ownerPhone || !data.upiId) {
          throw new Error("Phone number and UPI ID are required to claim this venue.");
        }
        // Claim: caller becomes owner; listing enters the moderation queue
        // with the contact/UPI data supplied by the claimer.
        await tx.update(venues).set({
          ownerUid:   caller.uid,
          ownerEmail: caller.email ?? "",
          ownerName:  caller.name ?? caller.email?.split("@")[0] ?? "Host",
          ownerPhone: data.ownerPhone ?? null,
          hostUpiId:  data.upiId ?? null,
          coverImage: data.coverImage || venue.coverImage,
          status:     "pending",
          updatedAt:  now,
        }).where(eq(venues.id, venue.id));
      }

      await tx.update(leads).set({
        status:          "quoted",
        hostQuote:       data.hostQuote ?? null,
        hostQuoteAmount: String(data.hostQuoteAmount),
        timeSlot:        data.timeSlot ?? lead.timeSlot,
        expiresAt,
        readByHost:      true,
        updatedAt:       now,
      }).where(eq(leads.id, data.leadId));

      await audit({ actor: { uid: caller.uid, email: caller.email ?? undefined }, action: claimedNow ? "venue.claim" : "lead.quote", target: { type: claimedNow ? "venue" : "lead", id: claimedNow ? venue.id : data.leadId }, metadata: claimedNow ? { venueId: venue.id } : { amount: String(data.hostQuoteAmount) } });
      if (claimedNow) {
        // Promote to host so nav/quotas follow ownership (best-effort, tx already committed).
        try {
          const db2 = getDb();
          const { users } = await import("@/db/schema");
          await db2.update(users).set({ isHost: true, role: "host" }).where(eq(users.id, caller.uid));
        } catch { /* best-effort */ }
      }

      return { guestUid: lead.guestUid, venueId: lead.venueId, claimedNow };
    });

    // Notify the guest that their quote is ready (post-commit)
    if (result.guestUid) {
      try {
        await dispatchNotification({
          uid:     result.guestUid,
          type:    "booking_created",
          title:   "You've received a quote! 💬",
          message: "The host has responded to your inquiry. Open your inquiry to review and pay securely.",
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
