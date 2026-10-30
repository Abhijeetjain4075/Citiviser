// app/api/admin/leads/route.ts
//
// Admin lead triage API. The only supported mutation is the narrow
// new -> pinged transition used when an administrator initiates a WhatsApp
// handoff. Quote, payment, booking and cancellation states are owned by their
// respective domain workflows and must never be set through this endpoint.

import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { dbAtomic } from "@/db/transaction";
import { getDb } from "@/db/client";
import { auditLog, leads, venues } from "@/db/schema";
import { generateId } from "@/lib/id";
import { requireAdmin } from "@/lib/auth";
import { readJsonWithinLimit } from "@/lib/requestBody";
import { checkRateLimit } from "@/lib/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE_HEADERS = { "Cache-Control": "no-store, max-age=0" } as const;
const MAX_BODY_BYTES = 16 * 1024;
const PATCH_SCHEMA = z.object({
  id: z.string().trim().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/),
  status: z.literal("pinged"),
}).strict();

function isSameOriginRequest(req: NextRequest): boolean {
  const rawOrigin = req.headers.get("origin");
  if (!rawOrigin || rawOrigin === "null") return false;
  try {
    return new URL(rawOrigin).origin === new URL(req.url).origin;
  } catch {
    return false;
  }
}

export async function GET(_req: NextRequest) {
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, {
      status: 401,
      headers: PRIVATE_HEADERS,
    });
  }

  try {
    const db = getDb();
    // Return only fields required by the triage UI. Guest contact details,
    // payment evidence, internal notes and other PII are not needed here.
    const rows = await db
      .select({
        id: leads.id,
        venueId: leads.venueId,
        venueName: venues.propertyName,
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
    return NextResponse.json({ error: "Unable to load leads right now." }, {
      status: 503,
      headers: PRIVATE_HEADERS,
    });
  }
}

export async function PATCH(req: NextRequest) {
  let actor;
  try {
    actor = await requireAdmin();
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, {
      status: 401,
      headers: PRIVATE_HEADERS,
    });
  }

  // This route is a cookie-authenticated browser endpoint. Reject absent,
  // opaque and cross-origin writes rather than relying on UI hiding alone.
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, {
      status: 403,
      headers: PRIVATE_HEADERS,
    });
  }

  const mediaType = req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (mediaType !== "application/json") {
    return NextResponse.json({ error: "Content-Type must be application/json." }, {
      status: 415,
      headers: PRIVATE_HEADERS,
    });
  }

  const limit = await checkRateLimit({
    key: `admin-leads:ping:${actor.uid}`,
    max: 30,
    windowMs: 10 * 60 * 1000,
    failClosed: true,
  });
  if (!limit.allowed) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    return NextResponse.json({
      error: limit.backendUnavailable
        ? "Lead triage is temporarily unavailable."
        : "Too many lead-triage actions. Please try again later.",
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
    return NextResponse.json({
      error: "Only the new-to-pinged lead-triage transition is supported.",
    }, {
      status: 400,
      headers: PRIVATE_HEADERS,
    });
  }

  try {
    const result = await dbAtomic(async (tx) => {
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

      // A retry after a successful response is idempotent and does not create
      // a second audit event.
      if (lead.status === "pinged") return { kind: "already_applied" as const };
      if (lead.status !== "new") return { kind: "invalid_transition" as const, status: lead.status };

      const [updated] = await tx
        .update(leads)
        .set({ status: "pinged", updatedAt: new Date() })
        .where(and(eq(leads.id, lead.id), eq(leads.status, "new"), isNull(leads.deletedAt)))
        .returning({ id: leads.id });

      if (!updated) return { kind: "invalid_transition" as const, status: lead.status };

      // Keep the audit event in the same database transaction as the state
      // change. A failed audit insert rolls back the status transition.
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

      return { kind: "updated" as const };
    });

    if (result.kind === "not_found") {
      return NextResponse.json({ error: "Lead not found." }, {
        status: 404,
        headers: PRIVATE_HEADERS,
      });
    }
    if (result.kind === "invalid_transition") {
      return NextResponse.json({
        error: "This lead can no longer be marked as pinged.",
        currentStatus: result.status,
      }, {
        status: 409,
        headers: PRIVATE_HEADERS,
      });
    }

    return NextResponse.json({
      ok: true,
      status: "pinged",
      idempotent: result.kind === "already_applied",
    }, { headers: PRIVATE_HEADERS });
  } catch {
    return NextResponse.json({ error: "Unable to update this lead right now." }, {
      status: 503,
      headers: PRIVATE_HEADERS,
    });
  }
}
