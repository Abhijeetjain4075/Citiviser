// app/api/admin/leads/route.ts
//
// Admin API for managing leads. Read all leads (admin only),
// update a lead's status (e.g. mark as "pinged" when a vendor
// WhatsApp pitch is sent).

import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { leads } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth";
import { readJsonWithinLimit } from "@/lib/requestBody";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest) {
  try { await requireAdmin(); } catch { return NextResponse.json({ error: "Unauthorized" }, { status: 401 }); }
  const db = getDb();
  const rows = await db.select().from(leads).orderBy(desc(leads.createdAt)).limit(500);
  return NextResponse.json({ leads: rows });
}

export async function PATCH(req: NextRequest) {
  try { await requireAdmin(); } catch { return NextResponse.json({ error: "Unauthorized" }, { status: 401 }); }
  // poka-yoke: bound request size before parsing privileged admin input.
  const parsedBody = await readJsonWithinLimit(req, 16 * 1024);
  if (!parsedBody.ok) {
    return NextResponse.json(
      { error: parsedBody.status === 413 ? "Request body exceeds the 16 KB limit." : "Malformed JSON request body." },
      { status: parsedBody.status },
    );
  }
  const body = parsedBody.value;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "JSON object required." }, { status: 400 });
  }
  const { id, status } = body as Record<string, unknown>;
  if (typeof id !== "string" || typeof status !== "string") {
    return NextResponse.json({ error: "id and status required" }, { status: 400 });
  }
  const validStatuses = ["new","pinged","quoted","pending_utr","accepted","rejected","expired","archived","cancelled","paid"] as const;
  if (!(validStatuses as readonly string[]).includes(status)) {
    return NextResponse.json({ error: "invalid status" }, { status: 400 });
  }
  const db = getDb();
  await db.update(leads).set({ status: status as any, updatedAt: new Date() }).where(eq(leads.id, id));
  return NextResponse.json({ ok: true });
}
