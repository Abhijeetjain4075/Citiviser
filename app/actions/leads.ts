"use server";

import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { Schemas } from "@/lib/validation";
import { dbAtomic } from "@/db/client";
import { leads, users, venues } from "@/db/schema";
import { generateId } from "@/lib/id";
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

class LeadRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LeadRequestError";
  }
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
  // Validate before touching limiter keys or the database.
  const parsed = LEAD_SCHEMA.safeParse(payload);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0].message };
  }
  const data = parsed.data;
  const h = await headers();
  const clientIp = getClientIp(h);

  // These limits are fail-closed: the inquiry endpoint already depends on
  // Postgres, so a DB outage cannot be used to bypass spam controls.
  const [rlVenue, rlIp] = await Promise.all([
    checkRateLimit({
      key: `lead:v:${data.venueId}:${clientIp}`,
      max: 8,
      windowMs: 60 * 60 * 1000,
      failClosed: true,
    }),
    checkRateLimit({
      key: `lead:${clientIp}`,
      max: 20,
      windowMs: 60 * 60 * 1000,
      failClosed: true,
    }),
  ]);

  if (rlVenue.backendUnavailable || rlIp.backendUnavailable) {
    return { success: false, error: "Inquiry service is temporarily unavailable. Please retry shortly." };
  }
  if (!rlVenue.allowed) {
    return { success: false, error: "This venue has received several inquiries from you recently. Please wait a bit before sending another." };
  }
  if (!rlIp.allowed) {
    return { success: false, error: "Too many requests from this network. Please try again later." };
  }

  const eventDateMs = indiaLocalDateTimeToEpoch(data.eventDate, "00:00");
  if (eventDateMs === null || eventDateMs < Date.now()) {
    return { success: false, error: "Please choose a future event date." };
  }

  // Optional identity is attached only when there is a usable verified session.
  let guestUid: string | null = null;
  let guestEmail = "";
  try {
    const caller = await getOptionalCaller();
    if (caller) {
      guestUid = caller.uid;
      guestEmail = caller.email ?? "";
    }
  } catch {
    // Anonymous inquiry is supported by design; no client-supplied UID is used.
  }
  if (!guestEmail) guestEmail = `${data.guestPhone}@leads.citiviser.in`;

  try {
    // Serialize inquiry creation with venue claim/review and payment submission.
    // Claim actions use the same venue row lock before inspecting active leads.
    const result = await dbAtomic(async (tx) => {
      const venueRows = await tx
        .select()
        .from(venues)
        .where(eq(venues.id, data.venueId))
        .limit(1)
        .for("update");
      const venue = venueRows[0];

      if (!venue || venue.deletedAt) {
        throw new LeadRequestError("This venue is no longer listed.");
      }
      if (venue.status !== "published" || !venue.verified || !venue.ownerUid || !venue.priceUnit) {
        throw new LeadRequestError("This venue is not accepting inquiries right now.");
      }

      const ownerRows = await tx
        .select({
          id: users.id,
          supabaseUid: users.supabaseUid,
          role: users.role,
          isHost: users.isHost,
          deletedAt: users.deletedAt,
        })
        .from(users)
        .where(eq(users.id, venue.ownerUid))
        .limit(1)
        .for("update");
      const owner = ownerRows[0];
      if (
        !owner ||
        owner.deletedAt ||
        owner.id !== venue.ownerUid ||
        owner.supabaseUid !== venue.ownerUid ||
        !owner.isHost ||
        (owner.role !== "host" && owner.role !== "admin")
      ) {
        throw new LeadRequestError("This venue's host account is not currently eligible to receive inquiries.");
      }

      // Capacity is re-read from the same locked row used for the transaction.
      const minCap = venue.minGuestCapacity ?? 0;
      const maxCap = venue.maxGuestCapacity;
      if (minCap > 0 && data.guestCount < minCap) {
        throw new LeadRequestError(`This venue needs at least ${minCap} guests. Please adjust your count.`);
      }
      if (maxCap !== null && maxCap > 0 && data.guestCount > maxCap) {
        throw new LeadRequestError(`This venue fits up to ${maxCap} guests. Please adjust your count.`);
      }

      const leadId = generateId("lead");
      await tx.insert(leads).values({
        id: leadId,
        venueId: data.venueId,
        ownerUid: venue.ownerUid,
        guestUid,
        guestName: data.guestName,
        guestEmail,
        guestPhone: data.guestPhone,
        eventDate: data.eventDate,
        guestCount: data.guestCount,
        eventType: data.eventType || "Wedding",
        message: data.message ?? null,
        timeSlot: null,
        status: "new",
      });

      return {
        leadId,
        ownerUid: venue.ownerUid,
        venueName: venue.propertyName,
        eventDate: data.eventDate,
        guestName: data.guestName,
      };
    });

    // Best-effort notification happens only after the transaction commits.
    try {
      await dispatchNotification({
        uid: result.ownerUid,
        type: "booking_created",
        title: "New inquiry received! 🔔",
        message: `${result.guestName} wants to book ${result.venueName} on ${result.eventDate}. Submit your quote now before it expires.`,
        link: `/host/quote/${result.leadId}`,
      });
    } catch (notificationError) {
      console.error("[leads] host notification failed:", notificationError instanceof Error ? notificationError.name : "UnknownError");
    }

    return { success: true, data: { leadId: result.leadId, venueName: result.venueName } };
  } catch (error) {
    if (error instanceof LeadRequestError) {
      return { success: false, error: error.message };
    }
    console.error("[leads] inquiry transaction failed:", error instanceof Error ? error.name : "UnknownError");
    return { success: false, error: "Could not submit your request. Please try again." };
  }
}
