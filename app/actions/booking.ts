"use server";
// app/actions/booking.ts — Citiviser Booking Engine (Postgres-backed)
//
// MIGRATION: was on Firestore, now on Drizzle/Postgres (Neon).
// Firebase Auth is still used for the caller identity; the rest of
// the state machine runs against the Postgres tables defined in
// db/schema/*.
//
// Atomic multi-step writes use dbAtomic() (BEGIN/COMMIT via the Neon
// WebSocket pool). Single-statement reads use getDb() (HTTP driver).

import { revalidatePath } from "next/cache";
import { eq, and, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { dbAtomic, getDb } from "@/db/client";
import { venues, leads, bookings, utrLedger } from "@/db/schema";
import { dispatchNotification } from "@/db/repo/notifications";
import { generateId } from "@/lib/id";
import { isValidUTR } from "@/lib/utils";
import type { ActionResult } from "@/types";

// ── 1. SCHEMA VALIDATION ─────────────────────────────────────────────────────
const BookingSchema = z.object({
  venueId:         z.string().trim().min(1, "Venue ID is required"),
  guestUid:        z.string().trim().min(1, "Guest UID is required"),
  guestName:       z.string().trim().min(2, "Name must be at least 2 characters"),
  guestEmail:      z.string().trim().email("Invalid email address"),
  guestPhone:      z.string().trim().min(10, "Phone number must be at least 10 digits"),
  eventDate:       z.string().trim().min(1, "Date is required"),
  timeSlot:        z.string().trim().min(1, "Time slot is required"),
  guestCount:      z.coerce.number().min(1, "At least 1 guest required"),
  eventType:       z.string().trim().min(1, "Event type is required"),
  specialRequests: z.string().trim().optional(),
});

const UTRSchema = z.object({
  leadId:   z.string().trim().min(1, "Lead ID is required"),
  venueId:  z.string().trim().min(1, "Venue ID is required"),
  utr:      z.string().trim().regex(/^[a-zA-Z0-9]{12}$/, "UTR must be exactly 12 alphanumeric characters"),
  guestUid: z.string().trim().min(1, "Guest UID is required"),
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
  const raw = {
    venueId:         formData.get("venueId")?.toString() || "",
    guestUid:        formData.get("guestUid")?.toString() || "",
    guestName:       formData.get("guestName")?.toString() || "",
    guestEmail:      formData.get("guestEmail")?.toString() || "",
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
      // Load venue
      const venueRows = await tx.select().from(venues).where(eq(venues.id, data.venueId)).limit(1);
      if (venueRows.length === 0) throw new Error("Venue not found.");
      const venue = venueRows[0];

      if (venue.status !== "published") throw new Error("Venue is not currently available for booking.");
      if (!venue.hostUpiId) throw new Error("This venue cannot accept bookings at this time (Missing Payment Gateway).");

      // Validate eventDate
      const eventDateMs = new Date(`${data.eventDate}T00:00:00Z`).getTime();
      if (isNaN(eventDateMs)) throw new Error("Invalid event date.");
      const oneDayFromNow = Date.now() + 24 * 60 * 60 * 1000;
      if (eventDateMs < oneDayFromNow) {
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

      // Conflict check — same venue + same date+time + active booking?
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
      const totalAmount  = Number(venue.price);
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
        ownerUid:          venue.ownerUid ?? "",
        ownerEmail:        venue.ownerEmail ?? "",
        hostName:          venue.ownerName,
        hostPhone:         venue.ownerPhone,
        hostUpiId:         venue.hostUpiId,
        guestUid:          data.guestUid,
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
        totalAmount,
        guestPhone: data.guestPhone,
      };
    });

    // Best-effort host notification
    try {
      await dispatchNotification({
        uid:     result.ownerUid,
        type:    "booking_created",
        title:   "New booking request",
        message: `${result.guestName} locked a slot for ${result.venueName} on ${result.eventDate}. Awaiting UTR.`,
        link:    "/host/bookings",
      });
    } catch (err: any) { console.error("Notification failed:", err); }

    return { success: true, data: { bookingId: result.bookingId } };
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message : "Booking initialization failed." };
  }
}

// ── 3. NOTIFY HOST OF NEW LEAD ────────────────────────────────────────────────
export async function notifyHostOfNewLead(formData: FormData): Promise<ActionResult> {
  const leadId    = formData.get("leadId")?.toString() || "";
  const venueId   = formData.get("venueId")?.toString() || "";
  const guestName = formData.get("guestName")?.toString() || "A guest";
  const eventDate = formData.get("eventDate")?.toString() || "";
  const guestPhone = formData.get("guestPhone")?.toString() || "";

  if (!leadId || !venueId) return { success: false, error: "Missing leadId or venueId." };

  try {
    const db = getDb();
    const rows = await db.select().from(venues).where(eq(venues.id, venueId)).limit(1);
    if (rows.length === 0) return { success: false, error: "Venue not found." };

    const venue = rows[0];
    if (venue.ownerUid) {
      await dispatchNotification({
        uid:     venue.ownerUid,
        type:    "booking_created",
        title:   "New inquiry received! 🔔",
        message: `${guestName} wants to book ${venue.propertyName} on ${eventDate}. Submit your quote now before it expires.`,
        link:    `/host/quote/${leadId}`,
      });
    }
    return { success: true };
  } catch (e: unknown) {
    console.error("notifyHostOfNewLead failed:", e);
    return { success: false, error: e instanceof Error ? e.message : "Notification dispatch failed." };
  }
}

// ── 4. SUBMIT UTR & AUTO-CONFIRM ─────────────────────────────────────────────
export async function submitUTR(formData: FormData): Promise<ActionResult> {
  const raw = {
    leadId:   formData.get("leadId")?.toString() || "",
    venueId:  formData.get("venueId")?.toString() || "",
    utr:      formData.get("utr")?.toString() || "",
    guestUid: formData.get("guestUid")?.toString() || "",
  };

  const parsed = UTRSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const { leadId, venueId, utr, guestUid } = parsed.data;
  if (!isValidUTR(utr)) return { success: false, error: "UTR must be exactly 12 alphanumeric characters." };
  if (isFraudulentUTR(utr)) return { success: false, error: "Security Engine flagged this UTR as invalid. Please enter the real UTR from your bank app." };

  try {
    const result = await dbAtomic(async (tx) => {
      // A. Validate the lead
      const leadRows = await tx.select().from(leads).where(eq(leads.id, leadId)).limit(1);
      if (leadRows.length === 0) throw new Error("Inquiry not found. It may have expired.");
      const lead = leadRows[0];

      if (lead.guestUid !== guestUid) throw new Error("Unauthorised action.");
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

      // B. Validate the venue
      const venueRows = await tx.select().from(venues).where(eq(venues.id, venueId)).limit(1);
      if (venueRows.length === 0) throw new Error("Venue not found.");
      const venue = venueRows[0];
      if (!venue.hostUpiId) throw new Error("This venue cannot accept payments at this time. Please contact support.");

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

      // D. Prevent double-spend
      const utrRows = await tx.select().from(utrLedger).where(eq(utrLedger.utr, utr)).limit(1);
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
        venueName:         lead.guestName ? (venue.propertyName) : venue.propertyName,
        venueCity:         venue.city,
        venueImage:        venue.coverImage,
        ownerUid:          venue.ownerUid ?? "",
        ownerEmail:        venue.ownerEmail ?? "",
        hostName:          venue.ownerName,
        hostPhone:         venue.ownerPhone,
        hostUpiId:         venue.hostUpiId,
        guestUid,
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

      // G. Lock the UTR
      await tx.insert(utrLedger).values({ utr, bookingId, leadId, guestUid, submittedAt: now });

      return {
        bookingId,
        ownerUid:  venue.ownerUid ?? "",
        guestUid,
        venueName: venue.propertyName,
        guestName: lead.guestName,
        eventDate: lead.eventDate,
        totalAmount,
        utr,
      };
    });

    // H. Notify both parties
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
          message: `Your payment UTR for ${result.venueName} on ${result.eventDate} has been received. The host will confirm within 24 hours.`,
          link:    "/guest",
        }),
      ]);
    } catch (err: any) { console.error("Notification failed:", err); }

    revalidatePath("/guest");
    revalidatePath("/host/bookings");
    return { success: true };
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message : "UTR submission failed." };
  }
}

// ── 5. HOST REJECTS UTR ───────────────────────────────────────────────────────
export async function hostRejectBooking(formData: FormData): Promise<ActionResult> {
  const bookingId = formData.get("bookingId")?.toString() || "";
  const hostUid   = formData.get("hostUid")?.toString() || "";
  const reason    = formData.get("reason")?.toString() || "Host rejected the UTR";

  if (!bookingId || !hostUid) return { success: false, error: "Missing required fields." };

  try {
    const result = await dbAtomic(async (tx) => {
      const rows = await tx.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
      if (rows.length === 0) throw new Error("Booking not found.");
      const booking = rows[0];

      if (booking.ownerUid !== hostUid) {
        throw new Error("Unauthorized. You do not own this venue's booking.");
      }
      if (booking.status !== "utr_submitted") {
        throw new Error(`Cannot reject a booking in "${booking.status}" state.`);
      }

      const now = new Date();
      await tx.update(bookings).set({
        status:              "cancelled",
        utrRejectedReason:   `Host rejected: ${reason}`,
        updatedAt:           now,
      }).where(eq(bookings.id, bookingId));

      if (booking.utr) {
        await tx.delete(utrLedger).where(eq(utrLedger.utr, booking.utr));
      }

      if (booking.leadId) {
        await tx.update(leads).set({
          status:    "new",
          updatedAt: now,
        }).where(eq(leads.id, booking.leadId));
      }

      return {
        utr:        booking.utr,
        ownerUid:   booking.ownerUid,
        guestUid:   booking.guestUid,
        venueName:  booking.venueName,
        guestName:  booking.guestName,
        eventDate:  booking.eventDate,
        leadId:     booking.leadId,
      };
    });

    try {
      await dispatchNotification({
        uid:     result.guestUid,
        type:    "booking_cancelled",
        title:   "Booking cancelled by host",
        message: `The host couldn't verify your UTR for ${result.venueName} on ${result.eventDate}. The slot is now released and you can resubmit.`,
        link:    "/guest",
      });
    } catch (err: any) { console.error("Notification failed:", err); }

    revalidatePath("/host/bookings");
    revalidatePath("/guest");
    return { success: true };
  } catch (e: unknown) {
    console.error("hostRejectBooking Error:", e);
    return { success: false, error: e instanceof Error ? e.message : "Failed to reject UTR." };
  }
}

// ── 6. CANCEL BOOKING (guest side) ───────────────────────────────────────────
export async function cancelBooking(formData: FormData): Promise<ActionResult> {
  const bookingId = formData.get("bookingId")?.toString() || "";
  const guestUid  = formData.get("guestUid")?.toString() || "";
  const reason    = formData.get("reason")?.toString() || "Cancelled by guest";

  if (!bookingId || !guestUid) return { success: false, error: "Missing required fields." };

  try {
    const result = await dbAtomic(async (tx) => {
      const rows = await tx.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
      if (rows.length === 0) throw new Error("Booking not found.");
      const booking = rows[0];

      if (booking.guestUid !== guestUid) throw new Error("Unauthorised action.");
      if (["completed", "cancelled", "refunded"].includes(booking.status)) {
        throw new Error("Cannot cancel a booking in this state.");
      }

      // FIX MED-6: TBD timeSlot falls under same-day (no refund)
      const timeSlotForParse = (booking.timeSlot === "TBD" || !booking.timeSlot) ? "23:59:59" : booking.timeSlot;
      const eventDateMs = new Date(`${booking.eventDate}T${timeSlotForParse}:00Z`).getTime();
      const hoursToEvent = (eventDateMs - Date.now()) / 3600000;

      const advanceAmount = Number(booking.advanceAmount);
      let refundAmount = 0;
      if (hoursToEvent >= 72)      refundAmount = Math.round(advanceAmount * 0.5);
      else if (hoursToEvent >= 24) refundAmount = Math.round(advanceAmount * 0.25);

      const now = new Date();
      await tx.update(bookings).set({
        status:    "cancelled",
        utrRejectedReason: reason,  // reuse field for cancellation reason
        updatedAt: now,
      }).where(eq(bookings.id, bookingId));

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
    } catch (err: any) { console.error("Notification failed:", err); }

    return { success: true };
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message : "Cancellation failed." };
  }
}

// ── 7. CONFIRM BOOKING (host side) ───────────────────────────────────────────
export async function confirmBooking(formData: FormData): Promise<ActionResult> {
  const bookingId = formData.get("bookingId")?.toString() || "";
  const hostUid   = formData.get("hostUid")?.toString() || "";

  if (!bookingId || !hostUid) return { success: false, error: "Missing required security parameters." };

  try {
    const result = await dbAtomic(async (tx) => {
      const rows = await tx.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
      if (rows.length === 0) throw new Error("Booking not found.");
      const booking = rows[0];

      if (booking.ownerUid !== hostUid) {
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
    } catch (err: any) { console.error("Notification failed:", err); }

    revalidatePath("/host/bookings");
    revalidatePath("/guest");
    return { success: true };
  } catch (e: unknown) {
    console.error("Confirmation Error:", e);
    return { success: false, error: e instanceof Error ? e.message : "Failed to confirm booking. Please try again." };
  }
}

// ── 8. LINK ANONYMOUS UID TO REAL ACCOUNT ────────────────────────────────────
export async function linkAnonLeadToRealUser(formData: FormData): Promise<ActionResult> {
  const leadId   = formData.get("leadId")?.toString() || "";
  const anonUid  = formData.get("anonUid")?.toString() || "";
  const realUid  = formData.get("realUid")?.toString() || "";
  const phone    = formData.get("phone")?.toString() || "";

  if (!leadId || !anonUid || !realUid) return { success: false, error: "Missing required fields." };
  if (anonUid === realUid) return { success: true };

  try {
    await dbAtomic(async (tx) => {
      const leadRows = await tx.select().from(leads).where(eq(leads.id, leadId)).limit(1);
      if (leadRows.length === 0) throw new Error("Lead not found.");
      const lead = leadRows[0];

      if (lead.guestUid !== anonUid) throw new Error("UID mismatch — cannot re-own this lead.");
      if (["accepted", "rejected", "archived"].includes(lead.status)) {
        throw new Error("Lead is already in a terminal state.");
      }

      const now = new Date();
      const leadUpdate: any = { guestUid: realUid, updatedAt: now };
      if (phone) leadUpdate.guestPhone = phone;
      await tx.update(leads).set(leadUpdate).where(eq(leads.id, leadId));

      // Re-own any related bookings
      const related = await tx
        .select({ id: bookings.id })
        .from(bookings)
        .where(and(eq(bookings.leadId, leadId), eq(bookings.guestUid, anonUid)));
      if (related.length > 0) {
        const bookingUpdate: any = { guestUid: realUid, updatedAt: now };
        if (phone) bookingUpdate.guestPhone = phone;
        await tx.update(bookings).set(bookingUpdate).where(inArray(bookings.id, related.map(b => b.id)));
      }
    });

    return { success: true };
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message : "UID migration failed." };
  }
}
