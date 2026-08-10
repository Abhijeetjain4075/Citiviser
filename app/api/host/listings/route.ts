// app/api/host/listings/route.ts
//
// Host-side API for managing their own venue listings. Returns the
// venues owned by the current authenticated user, and supports
// updating the images array.

import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { venues } from "@/db/schema";
import { eq, desc, and, isNull } from "drizzle-orm";
import { requireAuth } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest) {
  let caller;
  try { caller = await requireAuth(); } catch { return NextResponse.json({ error: "Unauthorized" }, { status: 401 }); }
  const db = getDb();
  const rows = await db
    .select()
    .from(venues)
    .where(and(eq(venues.ownerUid, caller.uid), isNull(venues.deletedAt)))
    .orderBy(desc(venues.createdAt));
  return NextResponse.json({ venues: rows });
}

export async function PATCH(req: NextRequest) {
  let caller;
  try { caller = await requireAuth(); } catch { return NextResponse.json({ error: "Unauthorized" }, { status: 401 }); }
  const body = await req.json().catch(() => ({}));
  const { id, images } = body ?? {};
  if (typeof id !== "string" || !Array.isArray(images)) {
    return NextResponse.json({ error: "id and images[] required" }, { status: 400 });
  }
  // Ensure the caller actually owns this venue
  const db = getDb();
  const [own] = await db.select({ id: venues.id, ownerUid: venues.ownerUid }).from(venues).where(eq(venues.id, id)).limit(1);
  if (!own || own.ownerUid !== caller.uid) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  await db.update(venues).set({ images: images as any, updatedAt: new Date() }).where(eq(venues.id, id));
  return NextResponse.json({ ok: true });
}
