// app/api/debug/blog-feed/route.ts
//
// Diagnose seo_keywords column. The text[] column is the
// source of the 'e.map is not a function' error.

import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { sql } from "drizzle-orm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const out: any = {};
  try {
    const db = getDb();

    // Get raw value of seo_keywords via raw SQL
    const r = await db.execute(sql`
      SELECT id,
             seo_keywords,
             pg_typeof(seo_keywords) AS type_name,
             array_length(seo_keywords, 1) AS len
        FROM blogs
       WHERE seo_keywords IS NOT NULL
       LIMIT 5
    `);
    out.raw = (r as any).rows ?? r;
  } catch (e: any) {
    out.err = e?.message;
    out.cause = e?.cause?.message;
  }
  return NextResponse.json(out);
}
