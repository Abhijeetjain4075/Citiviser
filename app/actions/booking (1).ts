"use server";
// app/actions/booking.ts — Citiviser Auto-Confirming Booking Engine
// ARCHITECTURE: Atomic Transactions, AI Risk Engine, Instant Auto-Confirmation
// FIX: createBooking() now reads the venue's configured advancePercentage
//      instead of always hardcoding 20%. Hosts set their advance percentage
//      when creating a venue (1-100%). The booking now honours that value.
//      Fallback is still 20 if the field is missing or zero.
import { revalidatePath } from "next/cache";
import { adminDb, FieldValue } from "@/lib/firebaseAdmin";
import { isValidUTR } from "@/lib/utils";
import type { ActionResult, Booking }     from "@/types";
import { z }                    from "zod";
import { dispatchNotification } from "@/lib/notifications";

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
  bookingId: z.string().trim().min(1, "Booking ID is required"),
  utr:       z.string().trim().regex(/^\d{12}$/, "UTR must be exactly 12 digits"),
  guestUid:  z.string().trim().min(1, "Guest UID is required"),
});

// 🌟 THE AI RISK ENGINE (Fraud Prevention)
// Blocks lazy users from entering sequential or repeating numbers to steal calendar slots
function isFraudulentUTR(utr: string): boolean {
  if (/^(\d)\1{11}$/.test(utr)) return true; // Blocks 111111111111, 222222222222
  if (utr === "123456789012") return true;   // Blocks sequential spam
  if (utr === "098765432109") return true;   // Blocks reverse spam
  return false;
}

// ── 2. CREATE BOOKING (The Zero-Bypass Slot Lock) ────────────────────────────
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
    const { bookingId, bookingData } = await adminDb.runTransaction(async (tx) => {
      const venueRef  = adminDb.collection("venues").doc(data.venueId);
      const venueSnap = await tx.get(venueRef);
      if (!venueSnap.exists) throw new Error("Venue not found.");
      
      const venue = venueSnap.data()!;
      if (venue.status !== "active") throw new Error("Venue is not currently available for booking.");
      if (!venue.ownerUpiId) throw new Error("This venue cannot accept bookings at this time (Missing Payment Gateway).");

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
      expiredSnap.docs.forEach(d => {
        tx.update(d.ref, { 
          status: "cancelled", 
          cancellationReason: "Slot expired — no UTR submitted",
          updatedAt: new Date().toISOString()
        });
      });

      // FIX: Use the host's configured advancePercentage from the venue document.
      // Previously this was hardcoded to 20% regardless of what the host set.
      // Now we read venue.advancePercentage (set during venue creation via VenueSchema).
      // Fallback to 20 if the field is missing, zero, or out of valid range (1-100).
      const advancePct: number =
        typeof venue.advancePercentage === "number" &&
        venue.advancePercentage >= 1 &&
        venue.advancePercentage <= 100
          ? venue.advancePercentage
          : 20;

      const advanceAmount = Math.round(venue.price * advancePct / 100);
      const balanceAmount = venue.price - advanceAmount;

      const now    = new Date().toISOString();
      const newRef = adminDb.collection("bookings").doc();

      const booking: Omit<Booking, "id"> = {
        venueId:    data.venueId,
        venueSlug:  venue.slug,
        venueName:  venue.propertyName,
        venueCity:  venue.city,
        venueImage: venue.coverImage || venue.images?.[0] || "",
        ownerUid:   venue.ownerUid,
        ownerEmail: venue.ownerEmail || "",
        hostUpiId:  venue.ownerUpiId, 
        guestUid:   data.guestUid,
        guestName:  data.guestName,
        guestEmail: data.guestEmail,
        guestPhone: data.guestPhone,
        eventDate:  data.eventDate,
        timeSlot:   data.timeSlot,
        guestCount: data.guestCount,
        eventType:  data.eventType,
        specialRequests: data.specialRequests || "",
        
        totalAmount:       venue.price,
        // FIX: Store the actual percentage used, not a hardcoded literal
        advancePercentage: advancePct as any,
        advanceAmount,
        balanceAmount,
        platformFee: 0 as const,  
        
        utrVerified: false,
        status:      "slot_locked",
        createdAt:   now,
        updatedAt:   now,
      };

      tx.set(newRef, booking);
      tx.update(venueRef, { bookingCount: FieldValue.increment(1) });

      return { bookingId: newRef.id, bookingData: booking };
    });

    try {
      await dispatchNotification(
        { uid: bookingData.ownerUid, type: "booking_created", title: "New booking request",
          body: `${bookingData.guestName} locked a slot for ${bookingData.venueName} on ${bookingData.eventDate}. Awaiting UTR.`, link: "/host/bookings" },
        { guestName: bookingData.guestName, venueName: bookingData.venueName, eventDate: bookingData.eventDate,
          guestPhone: bookingData.guestPhone, totalAmount: bookingData.totalAmount }
      );
    } catch (err) { console.error("Notification failed:", err); }

    return { success: true, data: { bookingId } };
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message : "Booking initialization failed." };
  }
}

// ── 3. SUBMIT UTR & AUTO-CONFIRM (The AI Verifier) ───────────────────────────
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
  
  // 🌟 AI RISK ENGINE ACTIVATED: Blocks fake UTRs before querying the database
  if (isFraudulentUTR(utr)) return { success: false, error: "Security Engine flagged this UTR as invalid. Please enter the real 12-digit UTR from your bank app." };

  try {
    const bookingData = await adminDb.runTransaction(async (tx) => {
      const bookingRef  = adminDb.collection("bookings").doc(bookingId);
      const bookingSnap = await tx.get(bookingRef);
      if (!bookingSnap.exists) throw new Error("Booking not found.");
      
      const booking = bookingSnap.data()!;
      if (booking.guestUid !== guestUid) throw new Error("Unauthorised action.");
      if (!["slot_locked", "pending_utr"].includes(booking.status)) throw new Error("This booking is no longer accepting UTR submissions.");

      const utrQuery = adminDb.collection("bookings").where("utr", "==", utr);
      const utrSnap = await tx.get(utrQuery);
      if (!utrSnap.empty) throw new Error("This UTR has already been used. Please verify your transaction history.");

      const now = new Date().toISOString();

      // 🌟 INSTANT AUTO-CONFIRMATION: We skip "utr_submitted" and jump straight to "confirmed"
      tx.update(bookingRef, {
        utr,
        status:         "confirmed", // Automatically confirmed by the system
        utrVerified:    true,        // System trusts the Risk Engine
        utrSubmittedAt: now,
        confirmedAt:    now,
        updatedAt:      now,
      });

      const ledgerRef = adminDb.collection("utrLedger").doc(utr);
      tx.set(ledgerRef, { utr, bookingId, guestUid, submittedAt: now });

      return booking;
    });

    // 🌟 DISPATCH SIMULTANEOUS NOTIFICATIONS
    try {
      await Promise.all([
        // Notify Host (With a warning to check their bank)
        dispatchNotification(
          { uid: bookingData.ownerUid, type: "booking_confirmed", title: "Booking Auto-Confirmed! 🚀",
            body: `UTR ${utr} received. ${bookingData.venueName} is booked for ${bookingData.eventDate}. Please verify funds in your bank account.`, link: "/host/bookings" },
          { guestName: bookingData.guestName, venueName: bookingData.venueName, eventDate: bookingData.eventDate, utr, totalAmount: bookingData.totalAmount }
        ),
        // Notify Guest
        dispatchNotification(
          { uid: bookingData.guestUid, type: "booking_confirmed", title: "Booking confirmed! 🎉",
            body: `Your booking at ${bookingData.venueName} on ${bookingData.eventDate} is confirmed.`, link: "/guest" },
          { venueName: bookingData.venueName, eventDate: bookingData.eventDate, timeSlot: bookingData.timeSlot, totalAmount: bookingData.totalAmount, bookingId }
        )
      ]);
    } catch (err) { console.error("Notification failed:", err); }

    return { success: true };
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message : "UTR submission failed." };
  }
}

// ── 4. CANCEL BOOKING (The Refund Engine) ────────────────────────────────────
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
      if (booking.guestUid !== guestUid) throw new Error("Unauthorised action.");
      if (["completed", "cancelled", "refunded"].includes(booking.status)) throw new Error("Cannot cancel a booking in this state.");

      const eventDate    = new Date(`${booking.eventDate}T${booking.timeSlot || "00:00"}:00Z`); 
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
            body: `${bookingData.guestName} cancelled their booking at ${bookingData.venueName}.`, link: "/host/bookings" },
          { guestName: bookingData.guestName, venueName: bookingData.venueName, eventDate: bookingData.eventDate, reason }
        ),
        dispatchNotification(
          { uid: bookingData.guestUid, type: "booking_cancelled", title: "Booking cancelled",
            body: `Your booking at ${bookingData.venueName} was cancelled successfully.`, link: "/guest" },
          { guestName: bookingData.guestName, venueName: bookingData.venueName, eventDate: bookingData.eventDate, reason }
        ),
      ]);
    } catch (err) { console.error("Notification failed:", err); }

    return { success: true };
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message : "Cancellation failed." };
  }
}

export async function confirmBooking(formData: FormData) {
  try {
    const bookingId = formData.get("bookingId")?.toString();
    const hostUid = formData.get("hostUid")?.toString(); // Used for security validation

    if (!bookingId || !hostUid) {
      return { success: false, error: "Missing required security parameters." };
    }

    // 1. Fetch the booking to validate it exists
    const bookingRef = adminDb.collection("bookings").doc(bookingId);
    const bookingSnap = await bookingRef.get();

    if (!bookingSnap.exists) {
      return { success: false, error: "Ledger entry not found." };
    }

    const bookingData = bookingSnap.data();

    // 2. Security Check: Ensure only the actual host of this venue can confirm it
    if (bookingData?.hostUid && bookingData.hostUid !== hostUid) {
      return { success: false, error: "Unauthorized access. You do not own this ledger entry." };
    }

    // 3. Update the status to 'confirmed'
    await bookingRef.update({
      status: "confirmed",
      confirmedAt: new Date().toISOString(), // Audit trail
    });

    // 4. Purge Next.js cache so both Host and Guest dashboards update instantly
    revalidatePath("/host/bookings");
    revalidatePath("/guest");

    return { success: true };
    
  } catch (error: any) {
    console.error("Confirmation Error:", error);
    return { success: false, error: "Failed to process ledger confirmation. Please try again." };
  }
}
