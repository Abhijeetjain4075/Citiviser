"use server";
// app/actions/leads.ts — Guest inquiry (lead) creation, Postgres-native.
//
// HISTORY: the inquiry flow previously wrote to Firestore after a silent
// Firebase anonymous sign-in. Anonymous auth is disabled in the Firebase
// project (identitytoolkit returns 400 ADMIN_ONLY_OPERATION), so every
// production inquiry died with "Failed to securely route request".
//
// NOW: a single server action that validates, rate-limits per IP, writes
// the lead to Postgres via db/repo/bookings.createLead, and notifies the
// host. No client-side auth is required — guestUid is nullable by design
// for anonymous inquiries. If a Supabase session cookie IS present we
// attach it via getOptionalCaller(), but its absence never blocks a lead.

import { headers } from "next/headers";
import { z } from "zod";
import { Schemas } from "@/lib/validation";
import { createLead } from "@/db/repo/bookings";
import { getVenueById } from "@/db/repo/venues";
import { dispatchNotification } from "@/db/repo/notifications";
import { getOptionalCaller } from "@/lib/auth";
import { checkRateLimit } from "@/db/repo/rateLimit";
import { indiaLocalDateTimeToEpoch } from "@/lib/bookingPolicy";
import type { ActionResult } from "@/types";

const LEAD_SCHEMA = z.object({
  venueId:         z.string().trim().min(1, "Venue is required"),
  guestName:       z.string().trim().min(2,  "Please enter your full name").max(80),
  guestPhone:      Schemas.phoneIndia,
  eventDate:       z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose an event date"),
  guestCount:      z.coerce.number().int("Guests must be a whole number").min(1, "At least 1 guest").max(100000),
  eventType:       z.string().trim().min(1).max(60).default("Wedding"),
  message:         z.string().trim().max(1000).optional(),
});

export interface SubmitLeadPayload {
  venueId:    string;
  guestName:  string;
  guestPhone: string;
  eventDate:  string;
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
  const rlVenue = await checkRateLimit({ key: `lead:v:${data.venueId}:${clientIp}`, max: 8, windowMs: 60 * 60 * 1000 });
  if (!rlVenue.allowed) {
    return { success: false, error: "This venue has received several inquiries from you recently. Please wait a bit before sending another." };
  }
  const rlIp = await checkRateLimit({ key: `lead:${clientIp}`, max: 20, windowMs: 60 * 60 * 1000 });
  if (!rlIp.allowed) {
    return { success: false, error: "Too many requests from this network. Please try again later." };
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
    if (venue.status !== "published" || !venue.ownerUid) {
      return { success: false, error: "This venue is not accepting inquiries right now." };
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

    // ── 4. Event date must be in the future ──
    const eventDateMs = indiaLocalDateTimeToEpoch(data.eventDate, "00:00");
    if (eventDateMs === null || eventDateMs < Date.now()) {
      return { success: false, error: "Please choose a future event date." };
    }

    // ── 5. Attach caller if logged in (optional) ──
    let guestUid: string | null = null;
    let guestEmail = "";
    try {
      const caller = await getOptionalCaller();
      if (caller) { guestUid = caller.uid; guestEmail = caller.email ?? ""; }
    } catch { /* anonymous is fine */ }

    if (!guestEmail) guestEmail = `${data.guestPhone}@leads.citiviser.in`;

    // ── 6. Persist to Postgres ──
    const leadId = await createLead({
      venueId:    data.venueId,
      ownerUid:   venue.ownerUid ?? undefined,
      guestUid:   guestUid ?? undefined,
      guestName:  data.guestName,
      guestEmail,
      guestPhone: data.guestPhone,
      eventDate:  data.eventDate,
      guestCount: data.guestCount,
      eventType:  data.eventType || "Wedding",
      message:    data.message,
    });

    // ── 7. Notify host (best-effort, non-blocking failure) ──
    if (venue.ownerUid) {
      try {
        await dispatchNotification({
          uid:     venue.ownerUid,
          type:    "booking_created",
          title:   "New inquiry received! 🔔",
          message: `${data.guestName} wants to book ${venue.propertyName} on ${data.eventDate}. Submit your quote now before it expires.`,
          link:    `/host/quote/${leadId}`,
        });
      } catch (err) {
        console.error("[leads] host notification failed:", err);
      }
    }

    return { success: true, data: { leadId, venueName: venue.propertyName } };
  } catch (err) {
    console.error("[leads] submitLead failed:", err);
    return { success: false, error: "Could not submit your request. Please try again." };
  }
}
