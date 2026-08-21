// app/api/admin/check-venue-images-type/route.ts
//
// Check the actual Postgres type of the venues.images column.

import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { sql } from "drizzle-orm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const db = getDb();
  const r: any = await db.execute(sql`
    SELECT column_name, data_type, udt_name
      FROM information_schema.columns
     WHERE table_name = 'venues' AND column_name IN ('images', 'amenities', 'rules')
  `);
  return NextResponse.json({ rows: (r as any).rows ?? r });
}
