// app/api/admin/fix-seo-keywords-column/route.ts
//
// One-shot: convert seo_keywords from jsonb → text[].
//
// The original migration created the column as jsonb, but the
// Drizzle schema declares it as text[]. Drizzle's postgres-js
// driver can't deserialize jsonb values as a text array, so every
// blog query that selects seoKeywords throws 'e.map is not a
// function' and the /blog page renders zero results.
//
// This script:
//   1. Casts jsonb values that are arrays to text[]
//   2. Wraps scalar strings into a single-element array
//   3. Defaults existing values to {} where they're unparseable
//   4. Sets the default to '{}' so future inserts without
//      seoKeywords get a valid empty array.

import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { sql } from "drizzle-orm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const db = getDb();
  const log: string[] = [];
  try {
    await db.execute(sql`ALTER TABLE blogs ALTER COLUMN seo_keywords DROP DEFAULT`);
    log.push("dropped default");

    await db.execute(sql`
      ALTER TABLE blogs
      ALTER COLUMN seo_keywords TYPE text[]
      USING CASE
        WHEN seo_keywords IS NULL THEN NULL
        WHEN jsonb_typeof(seo_keywords) = 'array' THEN
          ARRAY(SELECT jsonb_array_elements_text(seo_keywords))
        WHEN jsonb_typeof(seo_keywords) = 'string' THEN
          ARRAY[seo_keywords #>> '{}']
        ELSE ARRAY[]::text[]
      END
    `);
    log.push("cast jsonb → text[]");

    await db.execute(sql`ALTER TABLE blogs ALTER COLUMN seo_keywords SET DEFAULT '{}'`);
    log.push("set default {}");

    // Verify
    const r: any = await db.execute(sql`
      SELECT pg_typeof(seo_keywords) AS t,
             array_length(seo_keywords, 1) AS len
        FROM blogs LIMIT 1
    `);
    log.push("verify: " + JSON.stringify((r as any).rows?.[0] ?? r?.[0] ?? r));

    return NextResponse.json({ ok: true, log });
  } catch (err: any) {
    return NextResponse.json({ ok: false, err: err?.message, cause: err?.cause?.message, log }, { status: 500 });
  }
}
