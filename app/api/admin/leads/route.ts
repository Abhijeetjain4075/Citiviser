// app/api/admin/leads/route.ts
//
// Admin-only lead triage. A lead becomes "pinged" only after the
// administrator confirms the WhatsApp message was actually sent.

import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, isNull } from "drizzle-orm";
import { dbAtomic, getDb } from "@/db/client";
import { auditLog, leads, venues } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { readJsonWithinLimit } from "@/lib/requestBody";
import { getClientIP } from "@/lib/rateLimit";
import { generateId } from "@/lib/id";
import { z } from "zod";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

class LeadTriageError extends Error {
  constructor(message: string, readonly status: 404 | 409) {
    super(message);
    this.name = "LeadTriageError";
  }
}

const PingConfirmationSchema = z.object({
  id: z.string().trim().min(1).max(120),
  status: z.literal("pinged"),
  confirmedSent: z.literal(true),
});

export async function GET(_req: NextRequest) {
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json(
      { error: "Administrator access required." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const db = getDb();
    const rows = await db
      .select()
      .from(leads)
      .where(isNull(leads.deletedAt))
      .orderBy(desc(leads.createdAt))
      .limit(500);

    return NextResponse.json(
      { leads: rows },
      { headers: { "Cache-Control": "private, no-store, max-age=0" } },
    );
  } catch (error) {
    console.error("[adminLeads] read failed.", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { error: "Lead records are temporarily unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export async function PATCH(req: NextRequest) {
  let admin;
  try {
    admin = await requireAdmin();
  } catch {
    return NextResponse.json(
      { error: "Administrator access required." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const bounded = await readJsonWithinLimit(req, 4 * 1024);
  if (!bounded.ok) {
    return NextResponse.json(
      { error: bounded.status === 413 ? "Request body too large." : "Invalid JSON body." },
      { status: bounded.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  const parsed = PingConfirmationSchema.safeParse(bounded.value);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "A valid lead ID and explicit sent-message confirmation are required." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const requestIp = getClientIP(req);
  const userAgent = req.headers.get("user-agent")?.slice(0, 500) ?? null;

  try {
    await dbAtomic(async (tx) => {
      // Resolve the parent pointer without locking, then use the same global
      // lock order as lead creation, quotes, UTR, and claim approval:
      // venue first, dependent lead second.
      const pointerRows = await tx
        .select({ venueId: leads.venueId })
        .from(leads)
        .where(eq(leads.id, parsed.data.id))
        .limit(1);
      const pointer = pointerRows[0];
      if (!pointer) throw new LeadTriageError("Lead not found.", 404);

      const venueRows = await tx
        .select({
          id: venues.id,
          status: venues.status,
          ownerUid: venues.ownerUid,
          deletedAt: venues.deletedAt,
        })
        .from(venues)
        .where(eq(venues.id, pointer.venueId))
        .limit(1)
        .for("update");
      const venue = venueRows[0];
      if (!venue || venue.deletedAt || venue.status !== "published" || !venue.ownerUid) {
        throw new LeadTriageError("The lead is no longer attached to an active, host-owned listing.", 409);
      }

      const leadRows = await tx
        .select({
          id: leads.id,
          venueId: leads.venueId,
          status: leads.status,
          deletedAt: leads.deletedAt,
        })
        .from(leads)
        .where(eq(leads.id, parsed.data.id))
        .limit(1)
        .for("update");
      const lead = leadRows[0];
      if (!lead || lead.deletedAt) throw new LeadTriageError("Lead not found.", 404);
      if (lead.venueId !== venue.id) {
        throw new LeadTriageError("The lead's listing relationship changed. Refresh and retry.", 409);
      }
      if (lead.status !== "new") {
        throw new LeadTriageError("Only a new lead can be marked pinged.", 409);
      }

      const updated = await tx
        .update(leads)
        .set({ status: "pinged", updatedAt: new Date() })
        .where(and(
          eq(leads.id, lead.id),
          eq(leads.status, "new"),
          isNull(leads.deletedAt),
        ))
        .returning({ id: leads.id });
      if (updated.length !== 1) {
        throw new LeadTriageError("The lead changed before the status update. Refresh and retry.", 409);
      }

      await tx.insert(auditLog).values({
        id: generateId("audit"),
        actorUid: admin.uid,
        actorEmail: admin.email ?? null,
        action: "lead.admin.whatsapp_marked_sent",
        targetType: "lead",
        targetId: lead.id,
        ip: requestIp === "unknown" ? null : requestIp,
        userAgent,
        metadata: {
          venueId: venue.id,
          previousStatus: "new",
          resultingStatus: "pinged",
          confirmation: "admin_confirmed_whatsapp_message_sent",
        },
      });
    });

    return NextResponse.json(
      { ok: true, status: "pinged" },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof LeadTriageError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status, headers: { "Cache-Control": "no-store" } },
      );
    }

    console.error("[adminLeads] status update failed.", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { error: "Lead status could not be updated." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
