// app/api/admin/leads/route.ts
//
// Admin-only lead triage. A lead becomes "pinged" only after the
// administrator confirms the WhatsApp message was actually sent.

import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, getTableColumns, isNull, lt, or, sql } from "drizzle-orm";
import { dbAtomic, getDb } from "@/db/client";
import { auditLog, leads, users, venues } from "@/db/schema";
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

const PAGE_SIZE = 100;
const CursorSchema = z.object({
  // PostgreSQL timestamptz stores microseconds. Keep all six fractional digits
  // in the cursor instead of round-tripping through JavaScript Date (ms only).
  createdAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/),
  id: z.string().trim().min(1).max(120),
}).strict();

function decodeCursor(value: string | null): { createdAt: string; id: string } | null {
  if (!value) return null;
  if (value.length > 512 || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error("invalid_cursor");
  }

  const decoded = Buffer.from(value, "base64url");
  if (decoded.toString("base64url") !== value) throw new Error("invalid_cursor");

  let raw: unknown;
  try {
    raw = JSON.parse(decoded.toString("utf8"));
  } catch {
    throw new Error("invalid_cursor");
  }

  const parsed = CursorSchema.safeParse(raw);
  if (!parsed.success) throw new Error("invalid_cursor");

  const parsedDate = new Date(parsed.data.createdAt);
  if (
    !Number.isFinite(parsedDate.getTime()) ||
    parsedDate.toISOString().slice(0, 19) !== parsed.data.createdAt.slice(0, 19)
  ) {
    throw new Error("invalid_cursor");
  }
  return { createdAt: parsed.data.createdAt, id: parsed.data.id };
}

function encodeCursor(lead: { cursorCreatedAt: string; id: string }): string {
  return Buffer.from(JSON.stringify({
    createdAt: lead.cursorCreatedAt,
    id: lead.id,
  })).toString("base64url");
}

export async function GET(req: NextRequest) {
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json(
      { error: "Administrator access required." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  let cursor: { createdAt: string; id: string } | null;
  try {
    cursor = decodeCursor(req.nextUrl.searchParams.get("cursor"));
  } catch {
    return NextResponse.json(
      { error: "Invalid pagination cursor." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const db = getDb();
    // Bind an exact, six-digit UTC timestamp. Casting the parameter to
    // timestamptz lets PostgreSQL use the (created_at, id) keyset index without
    // losing the microseconds that JavaScript Date cannot represent.
    const cursorTimestamp = cursor
      ? sql`${cursor.createdAt}::timestamptz`
      : null;
    const where = cursor && cursorTimestamp
      ? and(
          isNull(leads.deletedAt),
          or(
            lt(leads.createdAt, cursorTimestamp),
            and(eq(leads.createdAt, cursorTimestamp), lt(leads.id, cursor.id)),
          ),
        )
      : isNull(leads.deletedAt);

    const rows = await db
      .select({
        ...getTableColumns(leads),
        cursorCreatedAt: sql<string>`to_char(${leads.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
      })
      .from(leads)
      .where(where)
      // Stable tie-breaker prevents records sharing created_at from being skipped.
      .orderBy(desc(leads.createdAt), desc(leads.id))
      .limit(PAGE_SIZE + 1);

    const hasMore = rows.length > PAGE_SIZE;
    const page = rows.slice(0, PAGE_SIZE);
    const last = page[page.length - 1];
    const nextCursor = hasMore && last ? encodeCursor(last) : null;
    // Cursor precision is an internal pagination detail; keep the public lead
    // payload identical to the row schema.
    const publicLeads = page.map(({ cursorCreatedAt: _cursorCreatedAt, ...lead }) => lead);

    return NextResponse.json(
      { leads: publicLeads, nextCursor },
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
          verified: venues.verified,
          ownerUid: venues.ownerUid,
          priceUnit: venues.priceUnit,
          deletedAt: venues.deletedAt,
        })
        .from(venues)
        .where(eq(venues.id, pointer.venueId))
        .limit(1)
        .for("update");
      const venue = venueRows[0];
      if (!venue || venue.deletedAt || venue.status !== "published" || !venue.verified || !venue.ownerUid || !venue.priceUnit) {
        throw new LeadTriageError("The lead is no longer attached to a reviewed, active host-owned listing.", 409);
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
        throw new LeadTriageError("The listing's host account is no longer eligible.", 409);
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
