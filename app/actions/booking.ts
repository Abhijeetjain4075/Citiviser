"use server";
// app/actions/booking.ts — Citiviser Auto-Confirming Booking Engine
// ARCHITECTURE: Atomic Transactions, AI Risk Engine, Lead-to-Booking Pipeline
//
// FIX #3 — submitUTR rewrite (key mismatch + wrong collection):
//   Old code sent "leadId" in FormData but read "bookingId" from it,
//   then queried the `bookings` collection which had no documents from
//   the lead-based flow. Now reads "leadId", queries `leads`, creates
//   a `bookings` record atomically, and confirms in one transaction.
//
// FIX #4 — Host notification after lead creation:
//   Added notifyHostOfNewLead() server action called by VenueBookingWidget
//   and InquirePage immediately after setDoc succeeds. Looks up the venue's
//   ownerUid and dispatches a notification + SMS to the host.

import { revalidatePath } from "next/cache";
import { adminDb, FieldValue } from "@/lib/firebaseAdmin";
import { isValidUTR } from "@/lib/utils";
import type { ActionResult, Booking } from "@/types";
import { z } from "zod";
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

// FIX: renamed bookingId → leadId to match what the booking page sends
const UTRSchema = z.object({
  leadId:   z.string().trim().min(1, "Lead ID is required"),
  venueId:  z.string().trim().min(1, "Venue ID is required"),
  utr:      z.string().trim().regex(/^[a-zA-Z0-9]{12}$/, "UTR must be exactly 12 alphanumeric characters"),
  guestUid: z.string().trim().min(1, "Guest UID is required"),
});

// ── AI RISK ENGINE ────────────────────────────────────────────────────────────
function isFraudulentUTR(utr: string): boolean {
  const lower = utr.toLowerCase();
  if (/^(.)\1{11}$/.test(lower)) return true;       // 111111111111 / aaaaaaaaaaaa
  if (lower === "123456789012") return true;
  if (lower === "098765432109") return true;
  return false;
}

// ── 2. CREATE BOOKING (direct flow — kept for backwards compatibility) ────────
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

      // FIX: eventDate was previously never validated as a future date. A guest
      // could lock a slot for yesterday, the host's bookingCount would still
      // increment, and the slot would appear "occupied" until the date passed.
      // Reject past or same-day events (must be at least tomorrow) so the
      // lead/booking pipeline and host quote turnaround have a real window.
      const eventDateMs = new Date(`${data.eventDate}T00:00:00Z`).getTime();
      if (isNaN(eventDateMs)) throw new Error("Invalid event date.");
      const oneDayFromNow = Date.now() + 24 * 60 * 60 * 1000;
      if (eventDateMs < oneDayFromNow) {
        throw new Error("Event date must be at least 1 day in the future.");
      }

      // FIX: guestCount was previously never checked against the venue's
      // min/max capacity. A guest could book 10,000 guests at a 50-person venue.
      // Enforce both bounds; tolerate missing fields on legacy venues.
      const minCap = typeof venue.minGuestCapacity === "number" ? venue.minGuestCapacity : 0;
      const maxCap = typeof venue.maxGuestCapacity === "number"
        ? venue.maxGuestCapacity
        : typeof venue.capacity === "number" ? venue.capacity : Infinity;
      if (maxCap !== Infinity && (data.guestCount < minCap || data.guestCount > maxCap)) {
        throw new Error(
          minCap === maxCap
            ? `This venue accommodates exactly ${maxCap} guests. Please adjust your guest count.`
            : `This venue accommodates ${minCap}–${maxCap} guests. Please adjust your guest count.`
        );
      }

      const conflictSnap = await tx.get(
        adminDb.collection("bookings")
          .where("venueId",   "==", data.venueId)
          .where("eventDate", "==", data.eventDate)
          .where("timeSlot",  "==", data.timeSlot)
          .where("status",    "in", ["slot_locked", "utr_submitted", "confirmed"])
      );
      if (!conflictSnap.empty) throw new Error("This slot is already booked. Please choose a different date or time.");

      const advancePct: number =
        typeof venue.advancePercentage === "number" &&
        venue.advancePercentage >= 1 &&
        venue.advancePercentage <= 100
          ? venue.advancePercentage : 20;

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

// ── 3. NOTIFY HOST OF NEW LEAD ────────────────────────────────────────────────
// FIX #4: This action is called by VenueBookingWidget and InquirePage right
// after the lead is written to Firestore. It looks up the venue owner and
// dispatches a notification so the host knows to visit /host/quote/[leadId].
export async function notifyHostOfNewLead(formData: FormData): Promise<ActionResult> {
  const leadId    = formData.get("leadId")?.toString() || "";
  const venueId   = formData.get("venueId")?.toString() || "";
  const guestName = formData.get("guestName")?.toString() || "A guest";
  const eventDate = formData.get("eventDate")?.toString() || "";
  const guestPhone = formData.get("guestPhone")?.toString() || "";

  if (!leadId || !venueId) return { success: false, error: "Missing leadId or venueId." };

  try {
    const venueSnap = await adminDb.collection("venues").doc(venueId).get();
    if (!venueSnap.exists) return { success: false, error: "Venue not found." };

    const venue = venueSnap.data()!;
    const ownerUid = venue.ownerUid;

    // Only notify if venue has a registered owner (active venues)
    // Unclaimed venues have no ownerUid — admin handles those manually
    if (ownerUid) {
      const quoteLink = `/host/quote/${leadId}`;
      await dispatchNotification(
        {
          uid:   ownerUid,
          type:  "booking_created",
          title: "New inquiry received! 🔔",
          body:  `${guestName} wants to book ${venue.propertyName} on ${eventDate}. Submit your quote now before it expires.`,
          link:  quoteLink,
        },
        {
          guestName,
          venueName:  venue.propertyName,
          eventDate,
          guestPhone,
          totalAmount: venue.price,
        }
      );
    }

    return { success: true };
  } catch (e: unknown) {
    // Non-fatal — lead is already written, notification failure shouldn't block guest
    console.error("notifyHostOfNewLead failed:", e);
    return { success: false, error: e instanceof Error ? e.message : "Notification dispatch failed." };
  }
}

// ── 4. SUBMIT UTR & AUTO-CONFIRM ─────────────────────────────────────────────
// FIX #3: Complete rewrite.
// Old: read "bookingId" key (was always empty), queried `bookings` collection
//      (had no documents from lead flow), failed Zod validation immediately.
// New: reads "leadId" key (matches what booking page sends), queries `leads`,
//      validates the lead, creates a `bookings` document atomically in the
//      same transaction, confirms the booking, and updates the lead status.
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
    const { bookingId, bookingData } = await adminDb.runTransaction(async (tx) => {
      // ── A. Validate the lead ──────────────────────────────────────────────
      const leadRef  = adminDb.collection("leads").doc(leadId);
      const leadSnap = await tx.get(leadRef);
      if (!leadSnap.exists) throw new Error("Inquiry not found. It may have expired.");

      const lead = leadSnap.data()!;
      if (lead.guestUid !== guestUid) throw new Error("Unauthorised action.");
      if (!["quoted"].includes(lead.status)) {
        throw new Error("This inquiry is no longer accepting payments. Please raise a new request.");
      }
      if (!lead.hostQuoteAmount || lead.hostQuoteAmount <= 0) {
        throw new Error("Host quote is missing. Please wait for the host to send a quote.");
      }

      // FIX P1-5: Enforce lead expiry server-side — the old code never checked this.
      // A lead expired 3 days ago with status "quoted" could still be paid against.
      if (lead.expiresAt) {
        const expiresAtMs = lead.expiresAt?.toMillis?.() ?? new Date(lead.expiresAt).getTime();
        if (Date.now() > expiresAtMs) {
          // Mark it expired atomically so the UI reflects it immediately
          tx.update(leadRef, { status: "expired", updatedAt: new Date().toISOString() });
          throw new Error("This inquiry has expired. Please submit a new request.");
        }
      }

      // FIX: eventDate from the lead was never validated as a future date.
      // A lead whose eventDate is in the past could still be paid against,
      // creating a "confirmed" booking for an event that already happened.
      // The lead expiry window above is unrelated to event date — a fresh
      // lead created today can still have a past eventDate (e.g., stale UI
      // or malicious client). Enforce the same "≥1 day in the future" rule
      // used in createBooking() for consistency.
      const eventDateMs = new Date(`${lead.eventDate}T00:00:00Z`).getTime();
      if (isNaN(eventDateMs) || eventDateMs < Date.now() + 24 * 60 * 60 * 1000) {
        throw new Error("This inquiry's event date has already passed. Please submit a new request.");
      }

      // ── B. Validate the venue ─────────────────────────────────────────────
      const venueRef  = adminDb.collection("venues").doc(venueId);
      const venueSnap = await tx.get(venueRef);
      if (!venueSnap.exists) throw new Error("Venue not found.");

      const venue = venueSnap.data()!;
      if (!venue.ownerUpiId) throw new Error("This venue cannot accept payments at this time. Please contact support.");

      // FIX P1-4: Double-booking conflict check — missing entirely from old submitUTR.
      // Without this, two guests could pay for the same venue+date simultaneously
      // and both get confirmed bookings.
      const conflictSnap = await tx.get(
        adminDb.collection("bookings")
          .where("venueId",   "==", venueId)
          .where("eventDate", "==", lead.eventDate)
          .where("status",    "in", ["slot_locked", "utr_submitted", "confirmed"])
          .limit(1)
      );
      if (!conflictSnap.empty) {
        throw new Error("This slot was just booked by another guest. Please contact the venue for an alternate date.");
      }

      // ── C. Prevent double-spend: check UTR not already used ───────────────
      const utrSnap = await tx.get(adminDb.collection("utrLedger").doc(utr));
      if (utrSnap.exists) throw new Error("This UTR has already been used. Please verify your transaction history.");

      // ── D. Create booking in utr_submitted state ──────────────────────────
      // FIX (caught during implementation): BookingStatus already has BOTH
      // "pending_utr" and "utr_submitted" as distinct values, and 3 existing
      // pages (host/bookings, guest, user/bookings) are fully built around
      // "utr_submitted" meaning "guest paid, host must verify" — complete with
      // icons, labels, and a "Verify UTR" action button. Using "utr_submitted"
      // here (not "pending_utr") connects this flow to that existing UI instead
      // of introducing a parallel, unsupported status string.
      const advancePct    = 20;
      const advanceAmount = Math.round(lead.hostQuoteAmount * advancePct / 100);
      const balanceAmount = lead.hostQuoteAmount - advanceAmount;
      const now    = new Date().toISOString();
      const newRef = adminDb.collection("bookings").doc();

      const booking: Omit<Booking, "id"> = {
        venueId,
        leadId,
        venueSlug:       venue.slug || "",
        venueName:       lead.venueName || venue.propertyName,
        venueCity:       venue.city,
        venueImage:      venue.coverImage || venue.images?.[0] || "",
        ownerUid:        venue.ownerUid,
        ownerEmail:      venue.ownerEmail || "",
        hostUpiId:       venue.ownerUpiId,
        guestUid,
        guestName:       lead.guestName,
        guestEmail:      lead.guestEmail || "",
        guestPhone:      lead.guestPhone,
        eventDate:       lead.eventDate,
        timeSlot:        "TBD",
        guestCount:      lead.guestCount,
        eventType:       lead.eventType,
        specialRequests: "",
        totalAmount:        lead.hostQuoteAmount,
        advancePercentage:  20 as const,
        advanceAmount,
        balanceAmount,
        platformFee:     0 as const,
        utr,
        utrVerified:     false,          // Host must verify; not auto-confirmed
        utrSubmittedAt:  now,
        status:          "utr_submitted", // Matches existing host/guest UI states
        createdAt:       now,
        updatedAt:       now,
      };

      tx.set(newRef, booking);

      // ── E. Update lead to pending_utr ─────────────────────────────────────
      // "pending_utr" here refers to the LEAD's state (distinct from the
      // BOOKING's "utr_submitted" state above) — the lead is no longer
      // actively awaiting a decision; it's parked while payment is verified.
      tx.update(leadRef, { status: "pending_utr", updatedAt: now });

      // ── F. Lock the UTR in ledger ─────────────────────────────────────────
      tx.set(adminDb.collection("utrLedger").doc(utr), {
        utr, bookingId: newRef.id, leadId, guestUid, submittedAt: now,
      });

      // ── G. Increment venue booking count ──────────────────────────────────
      tx.update(venueRef, { bookingCount: FieldValue.increment(1) });

      return { bookingId: newRef.id, bookingData: booking };
    });

    // ── H. Notify host to verify payment (non-fatal) ──────────────────────
    try {
      await Promise.all([
        dispatchNotification(
          {
            uid:   bookingData.ownerUid,
            type:  "booking_created",
            title: "Payment received — please verify! 💰",
            body:  `UTR ${utr} submitted by ${bookingData.guestName} for ${bookingData.venueName} on ${bookingData.eventDate}. Check your bank and confirm.`,
            link:  "/host/bookings",
          },
          { guestName: bookingData.guestName, venueName: bookingData.venueName, eventDate: bookingData.eventDate, utr, totalAmount: bookingData.totalAmount }
        ),
        dispatchNotification(
          {
            uid:   bookingData.guestUid,
            type:  "booking_created",
            title: "UTR submitted — awaiting host confirmation ⏳",
            body:  `Your payment UTR for ${bookingData.venueName} on ${bookingData.eventDate} has been received. The host will confirm within 24 hours.`,
            link:  "/guest",
          },
          { venueName: bookingData.venueName, eventDate: bookingData.eventDate, totalAmount: bookingData.totalAmount, bookingId }
        ),
      ]);
    } catch (err) { console.error("Notification failed:", err); }

    revalidatePath("/guest");
    revalidatePath("/host/bookings");

    return { success: true };
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message : "UTR submission failed." };
  }
}

// ── 6b. HOST REJECTS UTR (transitions utr_submitted → cancelled) ──────────────
// FIX: Previously the "Reject UTR" button in /host/bookings called
// cancelBooking() with only bookingId+hostUid in the FormData. cancelBooking
// requires a guestUid and verifies booking.guestUid === guestUid — so the
// reject button silently failed with "Unauthorised action." every time. This
// new action is the correct host-side counterpart: verifies the caller is
// the actual owner, transitions to cancelled, releases the UTR ledger slot
// (so the guest can resubmit if the UTR was a typo), and notifies both
// parties with host-rejection context.
export async function hostRejectBooking(formData: FormData): Promise<ActionResult> {
  const bookingId = formData.get("bookingId")?.toString() || "";
  const hostUid   = formData.get("hostUid")?.toString() || "";
  const reason    = formData.get("reason")?.toString() || "Host rejected the UTR";

  if (!bookingId || !hostUid) return { success: false, error: "Missing required fields." };

  try {
    const { utr, ownerUid, guestUid, venueName, guestName, eventDate, leadId } =
      await adminDb.runTransaction(async (tx) => {
        const ref  = adminDb.collection("bookings").doc(bookingId);
        const snap = await tx.get(ref);
        if (!snap.exists) throw new Error("Booking not found.");

        const booking = snap.data()!;
        // FIX: ownership check uses ownerUid, not hostUid (which doesn't exist on docs).
        if (booking.ownerUid !== hostUid) {
          throw new Error("Unauthorized. You do not own this venue's booking.");
        }
        if (booking.status !== "utr_submitted") {
          throw new Error(`Cannot reject a booking in "${booking.status}" state.`);
        }

        const now = new Date().toISOString();
        tx.update(ref, {
          status: "cancelled",
          cancellationReason: `Host rejected: ${reason}`,
          cancelledAt: now,
          updatedAt: now,
        });

        // Release the UTR ledger entry so a corrected UTR can be re-submitted.
        if (booking.utr) {
          tx.delete(adminDb.collection("utrLedger").doc(booking.utr));
        }

        // If this booking was created from a lead, revert the lead to "new"
        // so the host can re-submit a quote (or the system can re-offer it).
        if (booking.leadId) {
          tx.update(adminDb.collection("leads").doc(booking.leadId), {
            status: "new",
            rejectionReason: `Host rejected UTR for booking ${bookingId}`,
            updatedAt: now,
          });
        }

        return {
          utr: booking.utr,
          ownerUid: booking.ownerUid,
          guestUid: booking.guestUid,
          venueName: booking.venueName,
          guestName: booking.guestName,
          eventDate: booking.eventDate,
          leadId: booking.leadId,
        };
      });

    try {
      await dispatchNotification(
        {
          uid: guestUid,
          type: "booking_cancelled",
          title: "Booking cancelled by host",
          body: `The host couldn't verify your UTR for ${venueName} on ${eventDate}. The slot is now released and you can resubmit.`,
          link: "/guest",
        },
        { guestName, venueName, eventDate, reason }
      );
    } catch (err) { console.error("Notification failed:", err); }

    revalidatePath("/host/bookings");
    revalidatePath("/guest");
    return { success: true };
  } catch (e: unknown) {
    console.error("hostRejectBooking Error:", e);
    return { success: false, error: e instanceof Error ? e.message : "Failed to reject UTR." };
  }
}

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

      // FIX MED-6: For lead-flow bookings, timeSlot is "TBD" (set by
      // submitUTR when the booking is created from a lead). Parsing
      // eventDateT"00:00:00Z for those bookings made hoursToEvent = whole
      // day, so a guest cancelling 23 hours before a same-day event still
      // got a 25% refund. If the time slot is "TBD", parse the eventDate
      // at end-of-day local UTC so a same-day cancellation correctly
      // yields hoursToEvent < 24 (no refund).
      const timeSlotForParse = (booking.timeSlot === "TBD" || !booking.timeSlot) ? "23:59:59" : booking.timeSlot;
      const eventDate    = new Date(`${booking.eventDate}T${timeSlotForParse}:00Z`);
      const hoursToEvent = (eventDate.getTime() - Date.now()) / 3600000;

      let refundAmount = 0;
      if (hoursToEvent >= 72)      refundAmount = Math.round(booking.advanceAmount * 0.5);
      else if (hoursToEvent >= 24) refundAmount = Math.round(booking.advanceAmount * 0.25);

      const now = new Date().toISOString();
      tx.update(ref, { status: "cancelled", cancellationReason: reason, refundAmount, cancelledAt: now, updatedAt: now });

      // If this booking was created from a lead, revert the lead to rejected
      if (booking.leadId) {
        tx.update(adminDb.collection("leads").doc(booking.leadId), {
          status: "rejected",
          rejectionReason: "Cancelled by guest",
          updatedAt: now,
        });
      }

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

// ── 6. CONFIRM BOOKING (host manual confirm — legacy) ────────────────────────
// ── 6. HOST CONFIRMS PAYMENT (transitions utr_submitted → confirmed) ─────────
// FIX (found during implementation, not in original 27-issue audit):
// This function previously checked `bookingData?.hostUid !== hostUid` — but
// every booking record in this codebase is written with a field called
// `ownerUid`, never `hostUid`. Since `hostUid` was always undefined on real
// documents, the condition `bookingData?.hostUid && ...` was always falsy,
// meaning the entire ownership check was silently skipped. ANY authenticated
// host — not just the actual venue owner — could confirm ANY booking on the
// platform by guessing or enumerating a bookingId. This is a P0-severity
// authorization bypass that existed in the original code, found only once
// this function was traced end-to-end during the fix implementation.
//
// Also added: required status check (must be "utr_submitted" — can't confirm
// an already-cancelled or already-confirmed booking), lead status sync to
// "accepted", and guest notification on confirmation.
export async function confirmBooking(formData: FormData): Promise<ActionResult> {
  const bookingId = formData.get("bookingId")?.toString() || "";
  const hostUid   = formData.get("hostUid")?.toString() || "";

  if (!bookingId || !hostUid) return { success: false, error: "Missing required security parameters." };

  try {
    const bookingData = await adminDb.runTransaction(async (tx) => {
      const ref  = adminDb.collection("bookings").doc(bookingId);
      const snap = await tx.get(ref);
      if (!snap.exists) throw new Error("Booking not found.");

      const booking = snap.data()!;

      // FIX: was `bookingData?.hostUid && bookingData.hostUid !== hostUid` —
      // hostUid field never existed on real docs, so this always passed.
      // Correct field is `ownerUid`, and the check is now unconditional.
      if (booking.ownerUid !== hostUid) {
        throw new Error("Unauthorized. You do not own this venue's booking.");
      }
      if (booking.status !== "utr_submitted") {
        throw new Error(`Cannot confirm a booking in "${booking.status}" state.`);
      }

      const now = new Date().toISOString();
      tx.update(ref, {
        status:      "confirmed",
        utrVerified: true,
        confirmedAt: now,
        updatedAt:   now,
      });

      if (booking.leadId) {
        tx.update(adminDb.collection("leads").doc(booking.leadId), {
          status:    "accepted",
          updatedAt: now,
        });
      }

      return booking;
    });

    try {
      await dispatchNotification(
        {
          uid:   bookingData.guestUid,
          type:  "booking_confirmed",
          title: "Booking confirmed! 🎉",
          body:  `${bookingData.venueName} is yours on ${bookingData.eventDate}. See you there!`,
          link:  "/guest",
        },
        { venueName: bookingData.venueName, eventDate: bookingData.eventDate, totalAmount: bookingData.totalAmount, bookingId }
      );
    } catch (err) { console.error("Notification failed:", err); }

    revalidatePath("/host/bookings");
    revalidatePath("/guest");

    return { success: true };
  } catch (e: unknown) {
    console.error("Confirmation Error:", e);
    return { success: false, error: e instanceof Error ? e.message : "Failed to confirm booking. Please try again." };
  }
}

// ── 7. LINK ANONYMOUS UID TO REAL ACCOUNT ────────────────────────────────────
// FIX #5: When a guest submits inquiry anonymously and then logs in with Google,
// their real UID differs from the anon UID stored in the lead, causing a
// "Unauthorized" error on the track page.
// This action is called by the track page when it detects the mismatch.
// It re-owns the lead to the real UID atomically.
export async function linkAnonLeadToRealUser(formData: FormData): Promise<ActionResult> {
  const leadId   = formData.get("leadId")?.toString() || "";
  const anonUid  = formData.get("anonUid")?.toString() || "";
  const realUid  = formData.get("realUid")?.toString() || "";
  const phone    = formData.get("phone")?.toString() || "";

  if (!leadId || !anonUid || !realUid) return { success: false, error: "Missing required fields." };
  if (anonUid === realUid) return { success: true }; // No-op: already the same UID

  try {
    await adminDb.runTransaction(async (tx) => {
      const leadRef  = adminDb.collection("leads").doc(leadId);
      const leadSnap = await tx.get(leadRef);
      if (!leadSnap.exists) throw new Error("Lead not found.");

      const lead = leadSnap.data()!;
      // Security: only migrate if the stored UID matches the claimed anonUid
      if (lead.guestUid !== anonUid) throw new Error("UID mismatch — cannot re-own this lead.");
      // Don't allow re-owning completed/rejected leads
      if (["accepted", "rejected", "archived"].includes(lead.status)) {
        throw new Error("Lead is already in a terminal state.");
      }

      tx.update(leadRef, {
        guestUid:  realUid,
        ...(phone && { guestPhone: phone }),
        updatedAt: new Date().toISOString(),
      });

      // FIX: previously this only re-owned the lead. If the anon user had
      // already created a booking under the anon UID (e.g., via createBooking
      // or submitUTR for this same lead), the booking's guestUid stayed as
      // the anon UID — so after sign-in, the real user couldn't see their
      // own bookings in /guest, and /booking/[venueId] would 401 with
      // "Unauthorized". Atomically re-own any related booking to the real
      // UID within the same transaction so the two stay in sync.
      const bookingsSnap = await tx.get(
        adminDb.collection("bookings")
          .where("leadId", "==", leadId)
          .where("guestUid", "==", anonUid)
      );
      bookingsSnap.forEach((bookingDoc) => {
        tx.update(bookingDoc.ref, {
          guestUid:  realUid,
          ...(phone && { guestPhone: phone }),
          updatedAt: new Date().toISOString(),
        });
      });
    });

    return { success: true };
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message : "UID migration failed." };
  }
}
