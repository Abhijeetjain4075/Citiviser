// app/api/admin/publish-venues/route.ts
//
// One-shot: mark all unclaimed venues with names as "published"
// so the public /venues page shows them. Trigger after the
// Firebase → Postgres venue import.

import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { venues } from "@/db/schema";
import { isNull, and, eq } from "drizzle-orm";

export const runtime = "nodejs";
export const maxDuration = 60;

function checkAuth(req: NextRequest) {
  const expected = process.env.CRON_SECRET;
  if (!expected) return { ok: false, status: 500, error: "CRON_SECRET not configured" };
  const provided = req.headers.get("x-cron-secret") ?? req.nextUrl.searchParams.get("secret");
  if (provided !== expected) return { ok: false, status: 401, error: "Unauthorized" };
  return { ok: true };
}

export async function GET(req: NextRequest) {
  const auth = checkAuth(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const db = getDb();
  const result = await db
    .update(venues)
    .set({ status: "published" as any, updatedAt: new Date() })
    .where(and(eq(venues.status, "unclaimed" as any), isNull(venues.deletedAt)))
    .returning({ id: venues.id, status: venues.status });

  return NextResponse.json({ ok: true, published: result.length });
}

export async function POST(req: NextRequest) { return GET(req); }
