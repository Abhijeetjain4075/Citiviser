// lib/leadService.ts
// Shared inquiry-creation use case for web Server Actions and native API.
// Caller identity is supplied only after server-side session/JWT verification.
// Anonymous inquiries remain supported; client-supplied UIDs are never used.

import { eq } from "drizzle-orm";
import { z } from "zod";
import { Schemas } from "@/lib/validation";
import { dbAtomic } from "@/db/client";
import { leads, venues } from "@/db/schema";
import { generateId } from "@/lib/id";
import { dispatchNotification } from "@/db/repo/notifications";
import { checkRateLimit } from "@/db/repo/rateLimit";
import { indiaLocalDateTimeToEpoch, validateStayDateRange } from "@/lib/bookingPolicy";
import type { Caller } from "@/lib/auth";
import type { ActionResult } from "@/types";

const LEAD_SCHEMA = z.object({
  venueId: z.string().trim().min(1, "Venue is required"),
  guestName: z.string().trim().min(2, "Please enter your full name").max(80),
  guestPhone: Schemas.phoneIndia,
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose an event date"),
  checkoutDate: z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/, "Choose a checkout date").optional(),
  guestCount: z.coerce.number().int("Guests must be a whole number").min(1, "At least 1 guest").max(100000),
  eventType: z.string().trim().min(1).max(60).default("Wedding"),
  message: z.string().trim().max(1000).optional(),
});

export interface SubmitLeadPayload {
  venueId: string;
  guestName: string;
  guestPhone: string;
  eventDate: string;
  checkoutDate?: string;
  guestCount: number | string;
  eventType?: string;
  message?: string;
}

class LeadRequestError extends Error {
  constructor(message: string) { super(message); this.name = "LeadRequestError"; }
}

function getClientIp(headers: Headers): string {
  return (
    headers.get("x-vercel-forwarded-for")?.split(",")[0].trim() ||
    headers.get("x-real-ip") ||
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  ).slice(0, 45);
}

export async function submitLeadForCaller(
  payload: SubmitLeadPayload,
  caller: Caller | null,
  requestHeaders: Headers,
): Promise<ActionResult<{ leadId: string; venueName: string }>> {
  const parsed = LEAD_SCHEMA.safeParse(payload);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const data = parsed.data;
  const clientIp = getClientIp(requestHeaders);
  const [venueLimit, ipLimit] = await Promise.all([
    checkRateLimit({
      key: `lead:v:${data.venueId}:${clientIp}`,
      max: 8, windowMs: 60 * 60 * 1000, failClosed: true,
    }),
    checkRateLimit({
      key: `lead:${clientIp}`,
      max: 20, windowMs: 60 * 60 * 1000, failClosed: true,
    }),
  ]);

  if (venueLimit.backendUnavailable || ipLimit.backendUnavailable) {
    return { success: false, error: "Inquiry service is temporarily unavailable. Please retry shortly." };
  }
  if (!venueLimit.allowed) {
    return { success: false, error: "This venue has received several inquiries from you recently. Please wait a bit before sending another." };
  }
  if (!ipLimit.allowed) {
    return { success: false, error: "Too many requests from this network. Please try again later." };
  }

  const eventDateMs = indiaLocalDateTimeToEpoch(data.eventDate, "00:00");
  if (eventDateMs === null || eventDateMs < Date.now()) {
    return { success: false, error: "Please choose a future event date." };
  }

  const guestUid = caller?.uid ?? null;
  const guestEmail = caller?.email || `${data.guestPhone}@leads.citiviser.in`;

  try {
    const result = await dbAtomic(async (tx) => {
      // Maintain the venue-first lock order used by quote and payment flows.
      const venueRows = await tx
        .select()
        .from(venues)
        .where(eq(venues.id, data.venueId))
        .limit(1)
        .for("update");
      const venue = venueRows[0];

      if (!venue || venue.deletedAt) throw new LeadRequestError("This venue is no longer listed.");
      if (venue.status !== "published" || !venue.ownerUid) {
        throw new LeadRequestError("This venue is not accepting inquiries right now.");
      }

      const isStay = venue.listingType === "Stay";
      if (isStay) {
        const dateRangeError = validateStayDateRange(data.eventDate, data.checkoutDate);
        if (dateRangeError) throw new LeadRequestError(dateRangeError);
      } else if (data.checkoutDate) {
        throw new LeadRequestError("Checkout date is only applicable to stay listings.");
      }

      const minCapacity = venue.minGuestCapacity ?? 0;
      const maxCapacity = venue.maxGuestCapacity;
      if (minCapacity > 0 && data.guestCount < minCapacity) {
        throw new LeadRequestError(`This venue needs at least ${minCapacity} guests. Please adjust your count.`);
      }
      if (maxCapacity !== null && maxCapacity > 0 && data.guestCount > maxCapacity) {
        throw new LeadRequestError(`This venue fits up to ${maxCapacity} guests. Please adjust your count.`);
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
        checkoutDate: venue.listingType === "Stay" ? data.checkoutDate! : null,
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

    try {
      await dispatchNotification({
        uid: result.ownerUid,
        type: "booking_created",
        title: "New inquiry received!",
        message: `${result.guestName} wants to book ${result.venueName} on ${result.eventDate}. Submit your quote now before it expires.`,
        link: `/host/quote/${result.leadId}`,
      });
    } catch (notificationError) {
      console.error("[leads] host notification failed:",
        notificationError instanceof Error ? notificationError.name : "UnknownError");
    }

    return { success: true, data: { leadId: result.leadId, venueName: result.venueName } };
  } catch (error) {
    if (error instanceof LeadRequestError) return { success: false, error: error.message };
    console.error("[leads] inquiry transaction failed:",
      error instanceof Error ? error.name : "UnknownError");
    return { success: false, error: "Could not submit your request. Please try again." };
  }
}
