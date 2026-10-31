"use server";
// app/actions/leads.ts — Guest inquiry (lead) creation, Postgres-native.
//
// HISTORY: the inquiry flow previously wrote to Firestore after a silent
// Firebase anonymous sign-in. Anonymous auth is disabled in the Firebase
// project (identitytoolkit returns 400 ADMIN_ONLY_OPERATION), so every
// production inquiry died with "Failed to securely route request".
//
// NOW: a server action that validates, rate-limits per IP and account,
// requires a verified Supabase guest identity, writes the lead to Postgres,
// and notifies the host. Anonymous inquiries are deliberately disabled until
// a verified guest-identity/claim flow exists; otherwise checkout cannot prove
// that the person submitting a UTR owns the original inquiry.

import { headers } from "next/headers";
import { z } from "zod";
import { Schemas } from "@/lib/validation";
import { createLead } from "@/db/repo/bookings";
import { getVenueById } from "@/db/repo/venues";
import { isVenuePubliclyBookable } from "@/lib/venuePublication";
import { dispatchNotification } from "@/db/repo/notifications";
import { requireAuth } from "@/lib/auth";
import { getUserById } from "@/db/repo/users";
import { checkRateLimit } from "@/db/repo/rateLimit";
import { indiaLocalDateTimeToEpoch } from "@/lib/bookingPolicy";
import type { ActionResult } from "@/types";
import { emailNewBooking } from "@/lib/email";

const LEAD_SCHEMA = z.object({
  venueId:         z.string().trim().min(1, "Venue is required"),
  guestName:       z.string().trim().min(2,  "Please enter your full name").max(80),
  guestPhone:      Schemas.phoneIndia,
  eventDate:       z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose an event date"),
  checkoutDate:    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid check-out date").optional(),
  guestCount:      z.coerce.number().int("Guests must be a whole number").min(1, "At least 1 guest").max(100000),
  eventType:       z.string().trim().min(1).max(60).default("Wedding"),
  message:         z.string().trim().max(1000).optional(),
});

export interface SubmitLeadPayload {
  venueId:    string;
  guestName:  string;
  guestPhone: string;
  eventDate:  string;
  checkoutDate?: string;
  guestCount: number | string;
  eventType?: string;
  message?:   string;
}

function getClientIp(h: Headers): string {
  return (
    h.get("x-vercel-forwarded-for")?.split(",")[0].trim() ||
    h.get("x-real-ip") ||
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  ).slice(0, 45);
}

export async function submitLead(
  payload: SubmitLeadPayload
): Promise<ActionResult<{ leadId: string; venueName: string }>> {
  // Validate untrusted client-controlled fields before using them in rate-limit keys.
  const parsed = LEAD_SCHEMA.safeParse(payload);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0].message };
  }
  const data = parsed.data;

  // poka-yoke: malformed payloads cannot consume a per-venue bucket or create
  // attacker-controlled keys. Rate-limit only normalized, schema-validated IDs.
  const h = await headers();
  const clientIp = getClientIp(h);
  try {
    const rlVenue = await checkRateLimit({
      key: `lead:v:${data.venueId}:${clientIp}`,
      max: 8,
      windowMs: 60 * 60 * 1000,
      failClosed: true,
    });
    if (!rlVenue.allowed) {
      return {
        success: false,
        error: rlVenue.backendUnavailable
          ? "Inquiry submission is temporarily unavailable. Please retry shortly."
          : "This venue has received several inquiries from you recently. Please wait a bit before sending another.",
      };
    }
    const rlIp = await checkRateLimit({
      key: `lead:${clientIp}`,
      max: 20,
      windowMs: 60 * 60 * 1000,
      failClosed: true,
    });
    if (!rlIp.allowed) {
      return {
        success: false,
        error: rlIp.backendUnavailable
          ? "Inquiry submission is temporarily unavailable. Please retry shortly."
          : "Too many requests from this network. Please try again later.",
      };
    }
  } catch {
    return { success: false, error: "Inquiry service is temporarily unavailable. Please try again shortly." };
  }

  try {
    // ── 3. Venue must exist and be bookable ──
    const venue = await getVenueById(data.venueId);
    if (!venue || venue.deletedAt) {
      return { success: false, error: "This venue is no longer listed." };
    }
    // Only claimed, published inventory can receive guest inquiries.
    // Keep this server-side gate independent of the UI so forged server-action
    // requests cannot create leads against scraped/unclaimed inventory.
    if (!isVenuePubliclyBookable(venue)) {
      return { success: false, error: "This venue is not accepting inquiries until its host-authority review is complete." };
    }

    // ── 3b. Capacity sanity (host quotes blind without this) ──
    const minCap = (venue as any).minGuestCapacity ?? 0;
    const maxCap = (venue as any).maxGuestCapacity ?? null;
    if (typeof minCap === "number" && minCap > 0 && data.guestCount < minCap) {
      return { success: false, error: `This venue needs at least ${minCap} guests. Please adjust your count.` };
    }
    if (typeof maxCap === "number" && maxCap > 0 && data.guestCount > maxCap) {
      return { success: false, error: `This venue fits up to ${maxCap} guests. Please adjust your count.` };
    }

    // ── 4. Validate calendar dates in the platform business timezone ──
    // Compare India-local calendar midnight against the same 24-hour
    // minimum enforced again when the guest submits the UTR.
    const eventDateMs = indiaLocalDateTimeToEpoch(data.eventDate, "00:00");
    if (eventDateMs === null || eventDateMs < Date.now() + 24 * 60 * 60 * 1000) {
      return { success: false, error: "Choose a date at least 24 hours from now. This protects your request from expiring before payment." };
    }

    const isStay = venue.listingType === "Stay";
    if (isStay) {
      if (!data.checkoutDate) {
        return { success: false, error: "A check-out date is required for a stay." };
      }
      const checkoutDateMs = indiaLocalDateTimeToEpoch(data.checkoutDate, "00:00");
      if (checkoutDateMs === null || data.checkoutDate <= data.eventDate) {
        return { success: false, error: "Check-out must be a valid date after check-in." };
      }
    } else if (data.checkoutDate) {
      return { success: false, error: "Check-out dates are only valid for stay listings." };
    }

    // UTR submission requires lead.guestUid to equal the authenticated UID.
    // Never create anonymous inquiries that cannot be securely checked out.
    let caller;
    try {
      caller = await requireAuth();
    } catch {
      return { success: false, error: "Sign in before sending an inquiry so you can securely track and pay against your quote." };
    }
    if (!caller.email || !caller.emailVerified) {
      return { success: false, error: "Verify your email address before sending an inquiry." };
    }

    // Auth UUIDs are canonical. Legacy profile rows are not silently merged
    // by email: if a different legacy row owns the same email, keep the
    // account blocked pending an evidence-backed identity crosswalk.
    // poka-yoke: do not silently merge legacy profiles by email when Auth UUIDs diverge.
    const appUser = await getUserById(caller.uid);
    if (!appUser || appUser.deletedAt || (appUser.email && appUser.email.toLowerCase() !== caller.email.toLowerCase())) {
      return { success: false, error: "Your account profile needs secure verification before it can create bookings. Contact Citiviser support; do not create a second account." };
    }
    // poka-yoke: new leads cannot be created without a canonical host UID;
    // this blocks a syntactically valid inquiry that can never be paid/fulfilled.
    const ownerUid = venue.ownerUid;
    if (!ownerUid) {
      return { success: false, error: "This listing does not have an approved host account yet. Please choose another listing." };
    }
    const venueOwner = await getUserById(ownerUid);
    if (!venueOwner || venueOwner.deletedAt) {
      return { success: false, error: "This listing's host account is not ready to accept inquiries. Please choose another listing." };
    }

    const accountLimit = await checkRateLimit({
      key: "lead:account:" + caller.uid,
      max: 8,
      windowMs: 60 * 60 * 1000,
      failClosed: true,
    });
    if (!accountLimit.allowed) {
      return {
        success: false,
        error: accountLimit.backendUnavailable
          ? "Inquiry submission is temporarily unavailable. Please retry shortly."
          : "Too many inquiries from this account. Please try again later.",
      };
    }

    // ── 6. Persist to Postgres ──
    const leadId = await createLead({
      venueId:      data.venueId,
      ownerUid,
      guestUid:     caller.uid,
      guestName:    data.guestName,
      guestEmail:   caller.email,
      guestPhone:   data.guestPhone,
      eventDate:    data.eventDate,
      checkoutDate: data.checkoutDate,
      guestCount:   data.guestCount,
      eventType:    isStay ? "Stay" : (data.eventType || "Wedding"),
      message:      data.message,
    });

    // ── 7. Notify host (best-effort, non-blocking failure) ──
    try {
      await dispatchNotification({
        uid: ownerUid,
        type: "booking_created",
        title: "New inquiry received! 🔔",
        message: data.guestName + " wants to book " + venue.propertyName + (isStay ? " from " + data.eventDate + " to " + data.checkoutDate : " on " + data.eventDate) + ". Submit your quote now before it expires.",
        link: "/host/quote/" + leadId,
      });
    } catch (err) {
      console.error("[leads] host notification failed:", err);
    }

    // External email is optional and runs only after the inquiry is committed.
    // It must never roll back the lead or affect the guest's successful submit.
    try {
      await emailNewBooking({
        to: venueOwner.email ?? venue.ownerEmail ?? "",
        ownerName: venue.ownerName ?? "Host",
        guestName: data.guestName,
        venueName: venue.propertyName,
        eventDate: data.eventDate,
        guestPhone: data.guestPhone,
      });
    } catch (err) {
      console.error("[email] new inquiry notification failed:", err instanceof Error ? err.name : "UnknownError");
    }

    return { success: true, data: { leadId, venueName: venue.propertyName } };
  } catch (err) {
    console.error("[leads] submitLead failed:", err);
    return { success: false, error: "Could not submit your request. Please try again." };
  }
}
