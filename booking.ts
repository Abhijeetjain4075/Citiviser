"use server";
// app/actions/booking.ts — Booking server actions with atomic transactions

import { adminDb }       from "@/lib/firebaseAdmin";
import { FieldValue }    from "firebase-admin/firestore";
import { isValidUTR, calcBookingAmounts } from "@/lib/utils";
import type { ActionResult, Booking }     from "@/types";
import { z }             from "zod";

const ADMIN_EMAIL = process.env.ADMIN_EMAIL!;

// ── SCHEMAS ──────────────────────────────────────────────────────────────────
const BookingSchema = z.object({
  venueId:         z.string().min(1),
  guestUid:        z.string().min(1),
  guestName:       z.string().min(2),
  guestEmail:      z.string().email(),
  guestPhone:      z.string().min(10),
  eventDate:       z.string().min(1),
  timeSlot:        z.string().min(1),
  guestCount:      z.number().min(1),
  eventType:       z.string().min(1),
  specialRequests: z.string().optional(),
});

const UTRSchema = z.object({
  bookingId: z.string().min(1),
  utr:       z.string().regex(/^\d{12}$/, "UTR must be exactly 12 digits"),
  guestUid:  z.string().min(1),
});

// ── CREATE BOOKING (slot lock) ────────────────────────────────────────────────
export async function createBooking(formData: FormData): Promise<ActionResult<{ bookingId: string }>> {
  const raw = {
    venueId:         formData.get("venueId")         as string,
    guestUid:        formData.get("guestUid")         as string,
    guestName:       formData.get("guestName")        as string,
    guestEmail:      formData.get("guestEmail")       as string,
    guestPhone:      formData.get("guestPhone")       as string,
    eventDate:       formData.get("eventDate")        as string,
    timeSlot:        formData.get("timeSlot")         as string,
    guestCount:      Number(formData.get("guestCount")),
    eventType:       formData.get("eventType")        as string,
    specialRequests: formData.get("specialRequests")  as string | undefined,
  };

  const parsed = BookingSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };

  const data = parsed.data;

  try {
    // Atomic transaction: check slot, create booking
    const bookingId = await adminDb.runTransaction(async (tx) => {
      // 1. Get venue
      const venueRef  = adminDb.collection("venues").doc(data.venueId);
      const venueSnap = await tx.get(venueRef);
      if (!venueSnap.exists) throw new Error("Venue not found.");
      const venue = venueSnap.data()!;
      if (venue.status !== "active") throw new Error("Venue is not available.");

      // 2. Check for conflicting confirmed bookings on same date+slot
      const conflictSnap = await adminDb.collection("bookings")
        .where("venueId",   "==", data.venueId)
        .where("eventDate", "==", data.eventDate)
        .where("timeSlot",  "==", data.timeSlot)
        .where("status",    "in", ["slot_locked", "pending_utr", "utr_submitted", "confirmed"])
        .get();
      if (!conflictSnap.empty) throw new Error("This slot is already booked. Please choose a different date or time.");

      // 3. Auto-release expired slot_locked bookings (> 30 min old)
      const thirtyMinsAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();
      const expiredSnap = await adminDb.collection("bookings")
        .where("venueId",   "==", data.venueId)
        .where("eventDate", "==", data.eventDate)
        .where("status",    "==", "slot_locked")
        .where("createdAt", "<",  thirtyMinsAgo)
        .get();
      expiredSnap.docs.forEach(d => tx.update(d.ref, { status: "cancelled", cancellationReason: "Slot expired — no UTR submitted" }));

      // 4. Calculate amounts
      const { advanceAmount, balanceAmount, platformFee } = calcBookingAmounts(venue.price);
      const now = new Date().toISOString();
      const newRef = adminDb.collection("bookings").doc();

      const booking: Omit<Booking, "id"> = {
        venueId:    data.venueId,
        venueSlug:  venue.slug,
        venueName:  venue.propertyName,
        venueCity:  venue.city,
        venueImage: venue.coverImage || venue.images?.[0] || "",
        ownerUid:   venue.ownerUid,
        ownerEmail: venue.ownerEmail,
        guestUid:   data.guestUid,
        guestName:  data.guestName,
        guestEmail: data.guestEmail,
        guestPhone: data.guestPhone,
        eventDate:  data.eventDate,
        timeSlot:   data.timeSlot,
        guestCount: data.guestCount,
        eventType:  data.eventType,
        specialRequests: data.specialRequests,
        totalAmount:   venue.price,
        advanceAmount,
        balanceAmount,
        platformFee,
        utr:         "",
        utrVerified: false,
        status:      "slot_locked",
        createdAt:   now,
        updatedAt:   now,
      };

      tx.set(newRef, booking);
      tx.update(venueRef, { bookingCount: FieldValue.increment(1) });

      return newRef.id;
    });

    return { success: true, data: { bookingId } };
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message : "Booking failed." };
  }
}

// ── SUBMIT UTR ────────────────────────────────────────────────────────────────
export async function submitUTR(formData: FormData): Promise<ActionResult> {
  const raw = {
    bookingId: formData.get("bookingId") as string,
    utr:       (formData.get("utr") as string)?.trim(),
    guestUid:  formData.get("guestUid")  as string,
  };

  const parsed = UTRSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };

  const { bookingId, utr, guestUid } = parsed.data;
  if (!isValidUTR(utr)) return { success: false, error: "UTR must be exactly 12 digits." };

  try {
    await adminDb.runTransaction(async (tx) => {
      // 1. Get booking
      const bookingRef  = adminDb.collection("bookings").doc(bookingId);
      const bookingSnap = await tx.get(bookingRef);
      if (!bookingSnap.exists) throw new Error("Booking not found.");
      const booking = bookingSnap.data()!;
      if (booking.guestUid !== guestUid) throw new Error("Unauthorised.");
      if (!["slot_locked", "pending_utr"].includes(booking.status)) throw new Error("This booking is not awaiting UTR.");

      // 2. Check UTR uniqueness (global ledger)
      const utrSnap = await adminDb.collection("bookings").where("utr", "==", utr).get();
      if (!utrSnap.empty) throw new Error("This UTR has already been used. Please check your payment and try with the correct UTR.");

      // 3. Update booking
      tx.update(bookingRef, {
        utr,
        status:    "utr_submitted",
        updatedAt: new Date().toISOString(),
      });

      // 4. Log to UTR ledger
      const ledgerRef = adminDb.collection("utrLedger").doc(utr);
      tx.set(ledgerRef, { utr, bookingId, guestUid, submittedAt: new Date().toISOString() });
    });

    return { success: true };
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message : "UTR submission failed." };
  }
}

// ── CANCEL BOOKING ────────────────────────────────────────────────────────────
export async function cancelBooking(formData: FormData): Promise<ActionResult> {
  const bookingId = formData.get("bookingId") as string;
  const guestUid  = formData.get("guestUid")  as string;
  const reason    = (formData.get("reason")   as string) || "Cancelled by guest";

  if (!bookingId || !guestUid) return { success: false, error: "Missing required fields." };

  try {
    await adminDb.runTransaction(async (tx) => {
      const ref  = adminDb.collection("bookings").doc(bookingId);
      const snap = await tx.get(ref);
      if (!snap.exists) throw new Error("Booking not found.");
      const booking = snap.data()!;
      if (booking.guestUid !== guestUid) throw new Error("Unauthorised.");
      if (["completed", "cancelled", "refunded"].includes(booking.status)) throw new Error("Cannot cancel this booking.");

      const eventDate   = new Date(booking.eventDate);
      const hoursToEvent = (eventDate.getTime() - Date.now()) / 3600000;
      let refundAmount = 0;
      if (hoursToEvent >= 72)        refundAmount = Math.round(booking.advanceAmount * 0.5);
      else if (hoursToEvent >= 24)   refundAmount = Math.round(booking.advanceAmount * 0.25);

      tx.update(ref, {
        status:    "cancelled",
        cancellationReason: reason,
        refundAmount,
        cancelledAt: new Date().toISOString(),
        updatedAt:   new Date().toISOString(),
      });
    });

    return { success: true };
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message : "Cancellation failed." };
  }
}

// ── CONFIRM BOOKING (admin / AI) ──────────────────────────────────────────────
export async function confirmBooking(bookingId: string, adminEmail: string): Promise<ActionResult> {
  if (adminEmail !== ADMIN_EMAIL) return { success: false, error: "Unauthorised." };
  try {
    await adminDb.collection("bookings").doc(bookingId).update({
      status:      "confirmed",
      utrVerified: true,
      confirmedAt: new Date().toISOString(),
      updatedAt:   new Date().toISOString(),
    });
    return { success: true };
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message : "Failed." };
  }
}
