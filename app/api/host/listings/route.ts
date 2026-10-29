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
import { readJsonWithinLimit } from "@/lib/requestBody";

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
  // poka-yoke: prevent oversized or malformed bodies from reaching validation and DB work.
  const parsedBody = await readJsonWithinLimit(req, 32 * 1024);
  if (!parsedBody.ok) {
    return NextResponse.json(
      { error: parsedBody.status === 413 ? "Request body exceeds the 32 KB limit." : "Malformed JSON request body." },
      { status: parsedBody.status },
    );
  }
  const body = parsedBody.value;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "JSON object required." }, { status: 400 });
  }
  const { id, images, coverImage } = body as Record<string, unknown>;
  if (typeof id !== "string" || !Array.isArray(images)) {
    return NextResponse.json({ error: "id and images[] required" }, { status: 400 });
  }
  // Input validation: ownership proves WHO writes, not WHAT they write.
  // Without this, an unbounded array of arbitrary URLs (oversized payloads,
  // tracking pixels, phishing hosts, javascript:-adjacent tricks) flows
  // straight into <img src> on public venue pages.
  const MAX_IMAGES   = 12;
  const MAX_URL_LEN  = 500;
  const httpsUrl = (u: string) => {
    try { const p = new URL(u); return p.protocol === "https:" && !!p.hostname; } catch { return false; }
  };
  const cleaned: string[] = [];
  for (const raw of images.slice(0, MAX_IMAGES + 1)) {
    if (typeof raw !== "string" || raw.length > MAX_URL_LEN || !httpsUrl(raw)) {
      return NextResponse.json({ error: "Every image must be a https URL (max 500 chars)." }, { status: 400 });
    }
    cleaned.push(raw);
  }
  if (cleaned.length > MAX_IMAGES) {
    return NextResponse.json({ error: `At most ${MAX_IMAGES} images per venue.` }, { status: 400 });
  }
  if (coverImage !== undefined && (typeof coverImage !== "string" || coverImage.length > MAX_URL_LEN || !httpsUrl(coverImage))) {
    return NextResponse.json({ error: "coverImage must be a https URL (max 500 chars)." }, { status: 400 });
  }
  // Ensure the caller actually owns this venue
  const db = getDb();
  const [own] = await db.select({ id: venues.id, ownerUid: venues.ownerUid }).from(venues).where(eq(venues.id, id)).limit(1);
  if (!own || own.ownerUid !== caller.uid) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  await db.update(venues).set({
    images: cleaned,
    ...(coverImage ? { coverImage } : {}),
    updatedAt: new Date(),
  }).where(eq(venues.id, id));
  return NextResponse.json({ ok: true });
}
