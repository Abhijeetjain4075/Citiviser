"use server";
// app/actions/booking.ts — Booking server actions with atomic transactions

import { adminDb, FieldValue } from "@/lib/firebaseAdmin";
import { isValidUTR, calcBookingAmounts } from "@/lib/utils";
import type { ActionResult, Booking }     from "@/types";
import { z }                    from "zod";
import { dispatchNotification } from "@/lib/notifications";

// ── 1. SCHEMA UPGRADES (Coercion & Trimming) ──────────────────────────────────
const BookingSchema = z.object({
  venueId:         z.string().trim().min(1, "Venue ID is required"),
  // ⚠️ SECURITY NOTE: guestUid should ideally come from your verified server session, not client FormData.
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
  bookingId: z.string().trim().min(1, "Booking ID is required"),
  utr:       z.string().trim().regex(/^\d{12}$/, "UTR must be exactly 12 digits"),
  guestUid:  z.string().trim().min(1, "Guest UID is required"),
});

// ── CREATE BOOKING (Slot Lock) ────────────────────────────────────────────────
export async function createBooking(formData: FormData): Promise<ActionResult<{ bookingId: string }>> {
  // 2. SAFE EXTRACTION: Prevent Zod from crashing on null values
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
    // 3. TRANSACTION OPTIMIZATION: Return the constructed booking data so we don't have to fetch it again later.
    const { bookingId, bookingData } = await adminDb.runTransaction(async (tx) => {
      // READS MUST COME BEFORE WRITES IN FIRESTORE TRANSACTIONS
      
      const venueRef  = adminDb.collection("venues").doc(data.venueId);
      const venueSnap = await tx.get(venueRef);
      if (!venueSnap.exists) throw new Error("Venue not found.");
      const venue = venueSnap.data()!;
      if (venue.status !== "active") throw new Error("Venue is not available.");

      // 4. ATOMIC READS: Changed `adminDb.collection().get()` to `tx.get(query)`
      // If you don't use tx.get, the transaction cannot guarantee isolation, leading to double bookings!
      const conflictQuery = adminDb.collection("bookings")
        .where("venueId",   "==", data.venueId)
        .where("eventDate", "==", data.eventDate)
        .where("timeSlot",  "==", data.timeSlot)
        .where("status",    "in", ["slot_locked", "pending_utr", "utr_submitted", "confirmed"]);
      
      const conflictSnap = await tx.get(conflictQuery);
      if (!conflictSnap.empty) throw new Error("This slot is already booked. Please choose a different date or time.");

      const thirtyMinsAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();
      const expiredQuery = adminDb.collection("bookings")
        .where("venueId",   "==", data.venueId)
        .where("eventDate", "==", data.eventDate)
        .where("status",    "==", "slot_locked")
        .where("createdAt", "<",  thirtyMinsAgo);
      
      const expiredSnap = await tx.get(expiredQuery);

      // ALL READS ARE DONE. COMMENCE WRITES.
      expiredSnap.docs.forEach(d => {
        tx.update(d.ref, { 
          status: "cancelled", 
          cancellationReason: "Slot expired — no UTR submitted",
          updatedAt: new Date().toISOString()
        });
      });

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
        specialRequests: data.specialRequests || "",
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

      return { bookingId: newRef.id, bookingData: booking };
    });

    // 5. REMOVED REDUNDANT DATABASE CALL: We already have `bookingData` from the transaction.
    try {
      await dispatchNotification(
        { uid: bookingData.ownerUid, type: "booking_created", title: "New booking request",
          body: `${bookingData.guestName} booked ${bookingData.venueName} on ${bookingData.eventDate}.`, link: "/host/bookings" },
        { guestName: bookingData.guestName, venueName: bookingData.venueName, eventDate: bookingData.eventDate,
          guestPhone: bookingData.guestPhone, totalAmount: bookingData.totalAmount }
      );
    } catch (err) { console.error("Notification failed:", err); }

    return { success: true, data: { bookingId } };
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message : "Booking failed." };
  }
}

// ── SUBMIT UTR ────────────────────────────────────────────────────────────────
export async function submitUTR(formData: FormData): Promise<ActionResult> {
  const raw = {
    bookingId: formData.get("bookingId")?.toString() || "",
    utr:       formData.get("utr")?.toString() || "",
    guestUid:  formData.get("guestUid")?.toString() || "",
  };

  const parsed = UTRSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const { bookingId, utr, guestUid } = parsed.data;
  if (!isValidUTR(utr)) return { success: false, error: "UTR must be exactly 12 digits." };

  try {
    const bookingData = await adminDb.runTransaction(async (tx) => {
      const bookingRef  = adminDb.collection("bookings").doc(bookingId);
      const bookingSnap = await tx.get(bookingRef);
      if (!bookingSnap.exists) throw new Error("Booking not found.");
      
      const booking = bookingSnap.data()!;
      if (booking.guestUid !== guestUid) throw new Error("Unauthorised.");
      if (!["slot_locked", "pending_utr"].includes(booking.status)) throw new Error("This booking is not awaiting UTR.");

      // 6. ATOMIC UTR CHECK: Used tx.get(query) to prevent double-spending the same UTR globally.
      const utrQuery = adminDb.collection("bookings").where("utr", "==", utr);
      const utrSnap = await tx.get(utrQuery);
      if (!utrSnap.empty) throw new Error("This UTR has already been used. Please check your payment and try with the correct UTR.");

      const now = new Date().toISOString();

      tx.update(bookingRef, {
        utr,
        status:    "utr_submitted",
        updatedAt: now,
      });

      const ledgerRef = adminDb.collection("utrLedger").doc(utr);
      tx.set(ledgerRef, { utr, bookingId, guestUid, submittedAt: now });

      return booking;
    });

    try {
      await dispatchNotification(
        { uid: bookingData.ownerUid, type: "utr_submitted", title: "UTR submitted — verify payment",
          body: `UTR ${utr} received for ${bookingData.venueName} on ${bookingData.eventDate}.`, link: "/host/bookings" },
        { guestName: bookingData.guestName, venueName: bookingData.venueName, eventDate: bookingData.eventDate,
          utr, totalAmount: bookingData.totalAmount }
      );
    } catch (err) { console.error("Notification failed:", err); }

    return { success: true };
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message : "UTR submission failed." };
  }
}

// ── CANCEL BOOKING ────────────────────────────────────────────────────────────
export async function cancelBooking(formData: FormData): Promise<ActionResult> {
  const bookingId = formData.get("bookingId")?.toString() || "";
  const guestUid  = formData.get("guestUid")?.toString() || "";
  const reason    = formData.get("reason")?.toString() || "Cancelled by guest";

  if (!bookingId || !guestUid) return { success: false, error: "Missing required fields." };

  try {
    const bookingData = await adminDb.runTransaction(async (tx) => {
      const ref  = adminDb.collection("bookings").doc(bookingId);
      const snap = await tx.get(ref);
      if (!snap.exists) throw new Error("Booking not found.");
      
      const booking = snap.data()!;
      if (booking.guestUid !== guestUid) throw new Error("Unauthorised.");
      if (["completed", "cancelled", "refunded"].includes(booking.status)) throw new Error("Cannot cancel this booking.");

      // 7. TIMEZONE LOGIC FIX: Ensure your 'eventDate' parsing includes the actual time, 
      // or else 'new Date("2026-03-25")' will default to midnight UTC, skewing your refund hours.
      const eventDate    = new Date(`${booking.eventDate}T${booking.timeSlot || "00:00"}:00Z`); // Adjust timezone logic as needed for India
      const hoursToEvent = (eventDate.getTime() - Date.now()) / 3600000;
      
      let refundAmount = 0;
      if (hoursToEvent >= 72)       refundAmount = Math.round(booking.advanceAmount * 0.5);
      else if (hoursToEvent >= 24)  refundAmount = Math.round(booking.advanceAmount * 0.25);

      const now = new Date().toISOString();
      tx.update(ref, {
        status:             "cancelled",
        cancellationReason: reason,
        refundAmount,
        cancelledAt:  now,
        updatedAt:    now,
      });

      return booking;
    });

    try {
      await Promise.all([
        dispatchNotification(
          { uid: bookingData.ownerUid, type: "booking_cancelled", title: "Booking cancelled",
            body: `${bookingData.guestName} cancelled booking at ${bookingData.venueName} on ${bookingData.eventDate}.`, link: "/host/bookings" },
          { guestName: bookingData.guestName, venueName: bookingData.venueName, eventDate: bookingData.eventDate, reason }
        ),
        dispatchNotification(
          { uid: bookingData.guestUid, type: "booking_cancelled", title: "Booking cancelled",
            body: `Your booking at ${bookingData.venueName} on ${bookingData.eventDate} was cancelled.`, link: "/guest" },
          { guestName: bookingData.guestName, venueName: bookingData.venueName, eventDate: bookingData.eventDate, reason }
        ),
      ]);
    } catch (err) { console.error("Notification failed:", err); }

    return { success: true };
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message : "Cancellation failed." };
  }
}

// ── CONFIRM BOOKING (admin) ───────────────────────────────────────────────────
// 8. CRITICAL SECURITY FIX: Removed 'adminEmail' from parameters!
export async function confirmBooking(bookingId: string): Promise<ActionResult> {
  // YOU MUST GET ADMIN IDENTITY FROM THE SERVER SESSION HERE.
  // Example:
  // const session = await getServerSession();
  // if (session?.user?.email !== process.env.ADMIN_EMAIL) return { success: false, error: "Unauthorised." };

  try {
    const now = new Date().toISOString();
    await adminDb.collection("bookings").doc(bookingId).update({
      status:      "confirmed",
      utrVerified: true,
      confirmedAt: now,
      updatedAt:   now,
    });

    try {
      const bsnap = await adminDb.collection("bookings").doc(bookingId).get();
      const b = bsnap.data()!;
      await dispatchNotification(
        { uid: b.guestUid, type: "booking_confirmed", title: "Booking confirmed! 🎉",
          body: `Your booking at ${b.venueName} on ${b.eventDate} is confirmed.`, link: "/guest" },
        { venueName: b.venueName, eventDate: b.eventDate, timeSlot: b.timeSlot,
          totalAmount: b.totalAmount, bookingId }
      );
    } catch (err) { console.error("Notification failed:", err); }

    return { success: true };
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message : "Failed." };
  }
            }
  

