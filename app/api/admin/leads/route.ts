// app/api/admin/leads/route.ts
//
// Admin lead operations are deliberately narrow:
// - new -> pinged: record an administrator-initiated WhatsApp handoff.
// - new -> archived: manually resolve a lead only when it belongs to an
//   ownerless legacy listing, so a later host claim cannot silently inherit
//   guest data. No guest details are moved or exposed by this operation.

import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { dbAtomic } from "@/db/transaction";
import { getDb } from "@/db/client";
import { auditLog, bookings, leads, venues } from "@/db/schema";
import { generateId } from "@/lib/id";
import { requireAdmin } from "@/lib/auth";
import { readJsonWithinLimit } from "@/lib/requestBody";
import { checkRateLimit } from "@/lib/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE_HEADERS = { "Cache-Control": "no-store, max-age=0" } as const;
const MAX_BODY_BYTES = 16 * 1024;
const ACTIVE_BOOKING_STATUSES = ["slot_locked", "utr_submitted", "confirmed"] as const;
const CLAIMABLE_LEGACY_STATUSES = ["published", "unclaimed"] as const;
const LEGACY_ARCHIVE_REASON = "legacy_ownerless_claim_reconciliation" as const;

const LeadIdSchema = z.string().trim().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/);
const PATCH_SCHEMA = z.discriminatedUnion("status", [
  z.object({
    id: LeadIdSchema,
    status: z.literal("pinged"),
  }).strict(),
  z.object({
    id: LeadIdSchema,
    status: z.literal("archived"),
    reason: z.literal(LEGACY_ARCHIVE_REASON),
  }).strict(),
]);

function isSameOriginRequest(req: NextRequest): boolean {
  const rawOrigin = req.headers.get("origin");
  if (!rawOrigin || rawOrigin === "null") return false;
  try {
    return new URL(rawOrigin).origin === new URL(req.url).origin;
  } catch {
    return false;
  }
}

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, {
    status,
    headers: PRIVATE_HEADERS,
  });
}

export async function GET(_req: NextRequest) {
  try {
    await requireAdmin();
  } catch {
    return jsonError("Unauthorized", 401);
  }

  try {
    const db = getDb();
    // Return only fields needed by triage. The boolean indicates whether a
    // lead is attached to ownerless legacy inventory eligible for manual
    // reconciliation; no owner UID or guest PII is returned.
    const rows = await db
      .select({
        id: leads.id,
        venueId: leads.venueId,
        venueName: venues.propertyName,
        venueClaimable: sql<boolean>`(
          ${venues.ownerUid} IS NULL
          AND ${venues.status} IN ('published', 'unclaimed')
          AND ${venues.deletedAt} IS NULL
        )`,
        eventDate: leads.eventDate,
        checkoutDate: leads.checkoutDate,
        guestCount: leads.guestCount,
        eventType: leads.eventType,
        status: leads.status,
        createdAt: leads.createdAt,
        expiresAt: leads.expiresAt,
      })
      .from(leads)
      .leftJoin(venues, eq(leads.venueId, venues.id))
      .where(isNull(leads.deletedAt))
      .orderBy(desc(leads.createdAt))
      .limit(500);

    return NextResponse.json({ leads: rows }, { headers: PRIVATE_HEADERS });
  } catch {
    return jsonError("Unable to load leads right now.", 503);
  }
}

export async function PATCH(req: NextRequest) {
  let actor;
  try {
    actor = await requireAdmin();
  } catch {
    return jsonError("Unauthorized", 401);
  }

  if (!isSameOriginRequest(req)) {
    return jsonError("Cross-origin request rejected.", 403);
  }

  const mediaType = req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (mediaType !== "application/json") {
    return jsonError("Content-Type must be application/json.", 415);
  }

  const limit = await checkRateLimit({
    key: `admin-leads:action:${actor.uid}`,
    max: 30,
    windowMs: 10 * 60 * 1000,
    failClosed: true,
  });
  if (!limit.allowed) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    return NextResponse.json({
      error: limit.backendUnavailable
        ? "Lead operations are temporarily unavailable."
        : "Too many lead actions. Please try again later.",
    }, {
      status: limit.backendUnavailable ? 503 : 429,
      headers: { ...PRIVATE_HEADERS, "Retry-After": String(retryAfter) },
    });
  }

  const bounded = await readJsonWithinLimit(req, MAX_BODY_BYTES);
  if (!bounded.ok) {
    return NextResponse.json({
      error: bounded.status === 413 ? "Request body exceeds the 16 KB limit." : "Malformed JSON request body.",
    }, {
      status: bounded.status,
      headers: PRIVATE_HEADERS,
    });
  }

  const parsed = PATCH_SCHEMA.safeParse(bounded.value);
  if (!parsed.success) {
    return jsonError(
      "Only new-to-pinged handoff or explicitly reviewed legacy inquiry archival is supported.",
      400,
    );
  }

  try {
    const result = await dbAtomic(async (tx) => {
      if (parsed.data.status === "pinged") {
        const [lead] = await tx
          .select({
            id: leads.id,
            status: leads.status,
            deletedAt: leads.deletedAt,
          })
          .from(leads)
          .where(and(eq(leads.id, parsed.data.id), isNull(leads.deletedAt)))
          .limit(1)
          .for("update");

        if (!lead) return { kind: "not_found" as const };
        if (lead.status === "pinged") return { kind: "already_applied" as const };
        if (lead.status !== "new") {
          return { kind: "invalid_transition" as const, status: lead.status };
        }

        const [updated] = await tx
          .update(leads)
          .set({ status: "pinged", updatedAt: new Date() })
          .where(and(eq(leads.id, lead.id), eq(leads.status, "new"), isNull(leads.deletedAt)))
          .returning({ id: leads.id });

        if (!updated) {
          return { kind: "invalid_transition" as const, status: lead.status };
        }

        await tx.insert(auditLog).values({
          id: generateId("audit"),
          actorUid: actor.uid,
          actorEmail: actor.email,
          action: "lead.whatsapp_handoff_initiated",
          targetType: "lead",
          targetId: lead.id,
          ip: req.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim()
            ?? req.headers.get("x-real-ip")
            ?? null,
          userAgent: req.headers.get("user-agent")?.slice(0, 500) ?? null,
          metadata: {
            fromStatus: "new",
            toStatus: "pinged",
            meaning: "Admin initiated a WhatsApp handoff; delivery is not verified.",
          },
        });

        return { kind: "updated" as const, status: "pinged" as const };
      }

      // First read the relationship without a row lock, then take locks in the
      // same venue -> booking -> lead order as claimVenue. This avoids a
      // lead->venue / venue->lead deadlock with a concurrent host claim.
      const [leadReference] = await tx
        .select({
          id: leads.id,
          venueId: leads.venueId,
        })
        .from(leads)
        .where(and(eq(leads.id, parsed.data.id), isNull(leads.deletedAt)))
        .limit(1);

      if (!leadReference) return { kind: "not_found" as const };

      const [venue] = await tx
        .select({
          id: venues.id,
          ownerUid: venues.ownerUid,
          status: venues.status,
          deletedAt: venues.deletedAt,
        })
        .from(venues)
        .where(eq(venues.id, leadReference.venueId))
        .limit(1)
        .for("update");

      if (
        !venue ||
        venue.deletedAt ||
        venue.ownerUid !== null ||
        !CLAIMABLE_LEGACY_STATUSES.includes(venue.status as typeof CLAIMABLE_LEGACY_STATUSES[number])
      ) {
        return { kind: "not_legacy_claim" as const };
      }

      const activeBookings = await tx
        .select({ id: bookings.id })
        .from(bookings)
        .where(and(
          eq(bookings.venueId, venue.id),
          inArray(bookings.status, [...ACTIVE_BOOKING_STATUSES]),
          isNull(bookings.deletedAt),
        ))
        .limit(1)
        .for("update");

      if (activeBookings.length > 0) {
        return { kind: "active_booking" as const };
      }

      const [lead] = await tx
        .select({
          id: leads.id,
          venueId: leads.venueId,
          ownerUid: leads.ownerUid,
          status: leads.status,
        })
        .from(leads)
        .where(and(eq(leads.id, parsed.data.id), isNull(leads.deletedAt)))
        .limit(1)
        .for("update");

      if (!lead || lead.venueId !== venue.id) return { kind: "not_found" as const };
      if (lead.ownerUid !== null) return { kind: "not_legacy_claim" as const };
      if (lead.status !== "new") {
        return { kind: "invalid_transition" as const, status: lead.status };
      }

      const [updated] = await tx
        .update(leads)
        .set({ status: "archived", updatedAt: new Date() })
        .where(and(eq(leads.id, lead.id), eq(leads.status, "new"), isNull(leads.deletedAt)))
        .returning({ id: leads.id });

      if (!updated) {
        return { kind: "invalid_transition" as const, status: lead.status };
      }

      await tx.insert(auditLog).values({
        id: generateId("audit"),
        actorUid: actor.uid,
        actorEmail: actor.email,
        action: "lead.legacy_claim_reconciled",
        targetType: "lead",
        targetId: lead.id,
        ip: req.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim()
          ?? req.headers.get("x-real-ip")
          ?? null,
        userAgent: req.headers.get("user-agent")?.slice(0, 500) ?? null,
        metadata: {
          venueId: venue.id,
          fromStatus: "new",
          toStatus: "archived",
          reason: LEGACY_ARCHIVE_REASON,
          meaning: "Administrator manually confirmed the legacy inquiry no longer requires host action. Guest data was not reassigned.",
        },
      });

      return { kind: "updated" as const, status: "archived" as const };
    });

    if (result.kind === "not_found") return jsonError("Lead not found.", 404);
    if (result.kind === "not_legacy_claim") {
      return jsonError("This archival action is only available for a lead tied to an ownerless legacy listing.", 409);
    }
    if (result.kind === "active_booking") {
      return jsonError("The listing has an active reservation. Resolve it before closing legacy inquiries.", 409);
    }
    if (result.kind === "invalid_transition") {
      return NextResponse.json({
        error: "This lead can no longer use the requested transition.",
        currentStatus: result.status,
      }, {
        status: 409,
        headers: PRIVATE_HEADERS,
      });
    }

    if (result.kind === "already_applied") {
      return NextResponse.json({
        ok: true,
        status: "pinged",
        idempotent: true,
      }, { headers: PRIVATE_HEADERS });
    }

    return NextResponse.json({
      ok: true,
      status: result.status,
      idempotent: false,
    }, { headers: PRIVATE_HEADERS });
  } catch {
    return jsonError("Unable to update this lead right now.", 503);
  }
}
