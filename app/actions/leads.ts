"use server";

import { headers } from "next/headers";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { Schemas } from "@/lib/validation";
import { dbAtomic, getDb } from "@/db/client";
import { leads, venues } from "@/db/schema";
import { generateId } from "@/lib/id";
import { dispatchNotification } from "@/db/repo/notifications";
import { getOptionalCaller } from "@/lib/auth";
import { checkRateLimit } from "@/db/repo/rateLimit";
import { indiaLocalDateTimeToEpoch } from "@/lib/bookingPolicy";
import { IDEMPOTENCY_KEY_PATTERN, todayIST } from "@/lib/utils";
import { formatStayRange, validateStayRange } from "@/lib/stayBooking";
import type { ActionResult } from "@/types";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const LEAD_SCHEMA = z.object({
  venueId:         z.string().trim().min(1, "Venue is required"),
  guestName:       z.string().trim().min(2,  "Please enter your full name").max(80),
  guestPhone:      Schemas.phoneIndia,
  // Event listings send eventDate. Stay listings send checkInDate and
  // checkOutDate. A stay may send eventDate only as a legacy alias for the
  // check-in day; the server still requires an explicit check-out.
  eventDate:       z.string().regex(ISO_DATE, "Choose a valid date").optional(),
  checkInDate:     z.string().regex(ISO_DATE, "Choose a valid check-in date").optional(),
  checkOutDate:    z.string().regex(ISO_DATE, "Choose a valid check-out date").optional(),
  guestCount:      z.coerce.number().int("Guests must be a whole number").min(1, "At least 1 guest").max(100000),
  eventType:       z.string().trim().min(1).max(60).default("Wedding"),
  message:         z.string().trim().max(1000).optional(),
  // Client-generated retry key. A double submit or network retry with the same
  // key returns the first inquiry instead of creating a second one.
  idempotencyKey:  z.string().trim().regex(IDEMPOTENCY_KEY_PATTERN, "Invalid request key.").optional(),
});

export interface SubmitLeadPayload {
  venueId:    string;
  guestName:  string;
  guestPhone: string;
  /** Event day for event listings; legacy alias for check-in on stays. */
  eventDate?: string;
  checkInDate?: string;
  checkOutDate?: string;
  guestCount: number | string;
  eventType?: string;
  message?:   string;
  idempotencyKey?: string;
}

class LeadRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LeadRequestError";
  }
}

/** A retry key may only reveal a lead to the same inquirer. */
function isSameInquirer(
  lead: { guestUid: string | null; guestPhone: string },
  input: { guestUid: string | null; guestPhone: string },
): boolean {
  if (lead.guestUid !== null || input.guestUid !== null) return lead.guestUid === input.guestUid;
  return lead.guestPhone === input.guestPhone;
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

  // A stay sends a range; an event sends one day. The listing decides which
  // contract applies, and the server never guesses a unit from a client field.
  // A stay may check in today, so the event-only past-date rule applies only
  // when the payload carries no stay fields. The locked venue decides the mode.
  const hasStayFields = Boolean(data.checkInDate || data.checkOutDate);
  const eventDateMs = data.eventDate ? indiaLocalDateTimeToEpoch(data.eventDate, "00:00") : null;
  if (!hasStayFields && data.eventDate && (eventDateMs === null || eventDateMs < Date.now())) {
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
      if (venue.status !== "published" || !venue.ownerUid) {
        throw new LeadRequestError("This venue is not accepting inquiries right now.");
      }

      // ── Date contract ──────────────────────────────────────────────────
      // The listing type, read from the locked venue row, decides whether this
      // is a one-day event request or a stay range. A stay always needs a
      // check-out and gets its night count computed here, never on the client.
      const isStay = venue.listingType === "Stay";
      let resolvedEventDate: string;
      let stayCheckOut: string | null = null;
      let stayNights: number | null = null;

      if (isStay) {
        if (data.eventDate && data.checkInDate && data.eventDate !== data.checkInDate) {
          throw new LeadRequestError("Event date and check-in date disagree. Please reload and try again.");
        }
        const checkIn = data.checkInDate ?? data.eventDate ?? "";
        const range = validateStayRange({
          checkIn,
          checkOut: data.checkOutDate,
          todayIst: todayIST(),
        });
        if (!range.ok) throw new LeadRequestError(range.error);
        resolvedEventDate = range.range.checkIn;
        stayCheckOut = range.range.checkOut;
        stayNights = range.range.nights;
      } else {
        if (data.checkInDate || data.checkOutDate) {
          throw new LeadRequestError("Check-in and check-out dates apply only to stay listings.");
        }
        if (!data.eventDate) throw new LeadRequestError("Choose an event date.");
        resolvedEventDate = data.eventDate;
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

      // Idempotent retry. The venue lock above serialises two submissions, so
      // the second one always sees the first committed row. The unique index on
      // idempotency_key is the database-level backstop.
      if (data.idempotencyKey) {
        const existingRows = await tx
          .select()
          .from(leads)
          .where(and(eq(leads.idempotencyKey, data.idempotencyKey), isNull(leads.deletedAt)))
          .limit(1);
        const existing = existingRows[0];
        if (existing) {
          if (existing.venueId !== venue.id || !isSameInquirer(existing, { guestUid, guestPhone: data.guestPhone })) {
            throw new LeadRequestError("This request key is already in use. Reload the page and try again.");
          }
          // A retry key must also describe the same dates, otherwise the guest
          // would receive an inquiry for a different range than they asked.
          if (existing.eventDate !== resolvedEventDate || (existing.stayCheckOut ?? null) !== stayCheckOut) {
            throw new LeadRequestError("This request key was used for different dates. Reload the page and try again.");
          }
          return {
            leadId: existing.id,
            ownerUid: venue.ownerUid,
            venueName: venue.propertyName,
            dateLabel: isStay && stayCheckOut && stayNights
              ? formatStayRange({ checkIn: resolvedEventDate, checkOut: stayCheckOut, nights: stayNights })
              : existing.eventDate,
            guestName: existing.guestName,
            idempotent: true,
          };
        }
      }

      const leadId = generateId("lead");
      await tx.insert(leads).values({
        id: leadId,
        idempotencyKey: data.idempotencyKey ?? null,
        venueId: data.venueId,
        ownerUid: venue.ownerUid,
        guestUid,
        guestName: data.guestName,
        guestEmail,
        guestPhone: data.guestPhone,
        eventDate: resolvedEventDate,
        dateMode: isStay ? "stay" : "event",
        stayCheckIn: isStay ? resolvedEventDate : null,
        stayCheckOut,
        stayNights,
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
        dateLabel: isStay && stayCheckOut && stayNights
          ? formatStayRange({ checkIn: resolvedEventDate, checkOut: stayCheckOut, nights: stayNights })
          : resolvedEventDate,
        guestName: data.guestName,
        idempotent: false,
      };
    });

    // A retry must not notify the host twice.
    if (result.idempotent) {
      return { success: true, data: { leadId: result.leadId, venueName: result.venueName } };
    }

    // Best-effort notification happens only after the transaction commits.
    try {
      await dispatchNotification({
        uid: result.ownerUid,
        type: "booking_created",
        title: "New inquiry received! 🔔",
        message: `${result.guestName} wants to book ${result.venueName} for ${result.dateLabel}. Submit your quote now before it expires.`,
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
    const code = (error as { code?: unknown; cause?: { code?: unknown } } | null)?.code
      ?? (error as { cause?: { code?: unknown } } | null)?.cause?.code;
    if (code === "23505" && data.idempotencyKey) {
      // A concurrent submission committed first. Return the original inquiry
      // only when it belongs to this inquirer.
      const existingRows = await getDb()
        .select({
          id: leads.id,
          venueId: leads.venueId,
          guestUid: leads.guestUid,
          guestPhone: leads.guestPhone,
          venueName: venues.propertyName,
        })
        .from(leads)
        .innerJoin(venues, eq(leads.venueId, venues.id))
        .where(and(eq(leads.idempotencyKey, data.idempotencyKey), isNull(leads.deletedAt)))
        .limit(1);
      const existing = existingRows[0];
      if (
        existing
        && existing.venueId === data.venueId
        && isSameInquirer(existing, { guestUid, guestPhone: data.guestPhone })
      ) {
        return { success: true, data: { leadId: existing.id, venueName: existing.venueName } };
      }
    }
    console.error("[leads] inquiry transaction failed:", error instanceof Error ? error.name : "UnknownError");
    return { success: false, error: "Could not submit your request. Please try again." };
  }
}
