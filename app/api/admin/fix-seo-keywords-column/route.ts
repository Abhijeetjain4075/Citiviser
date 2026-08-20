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
// Strategy: add a new text[] column, backfill from jsonb, drop
// the jsonb column, rename the new one back. Postgres won't let
// a USING clause contain a subquery, so we do it the round-about
// way. The migration is one-shot — run once, then delete the
// endpoint.

import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { sql } from "drizzle-orm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const db = getDb();
  const log: string[] = [];
  try {
    // Step 1: add a new text[] column
    await db.execute(sql`ALTER TABLE blogs ADD COLUMN IF NOT EXISTS seo_keywords_new text[]`);
    log.push("added seo_keywords_new text[]");

    // Step 2: backfill from jsonb. Array values go through as
    // text[]; string values get wrapped; everything else is null.
    await db.execute(sql`
      UPDATE blogs SET seo_keywords_new =
        CASE
          WHEN seo_keywords IS NULL THEN NULL
          WHEN jsonb_typeof(seo_keywords) = 'array' THEN
            ARRAY(SELECT jsonb_array_elements_text(seo_keywords))
          WHEN jsonb_typeof(seo_keywords) = 'string' THEN
            ARRAY[seo_keywords #>> '{}']
          ELSE ARRAY[]::text[]
        END
    `);
    log.push("backfilled seo_keywords_new");

    // Step 3: drop the old jsonb column
    await db.execute(sql`ALTER TABLE blogs DROP COLUMN seo_keywords`);
    log.push("dropped old seo_keywords jsonb");

    // Step 4: rename the new column to take the original name
    await db.execute(sql`ALTER TABLE blogs RENAME COLUMN seo_keywords_new TO seo_keywords`);
    log.push("renamed seo_keywords_new → seo_keywords");

    // Step 5: set default
    await db.execute(sql`ALTER TABLE blogs ALTER COLUMN seo_keywords SET DEFAULT '{}'`);
    log.push("set default {}");

    // Verify
    const r: any = await db.execute(sql`
      SELECT pg_typeof(seo_keywords) AS t,
             array_length(seo_keywords, 1) AS len
        FROM blogs WHERE seo_keywords IS NOT NULL LIMIT 1
    `);
    log.push("verify: " + JSON.stringify((r as any).rows?.[0] ?? r?.[0] ?? r));

    return NextResponse.json({ ok: true, log });
  } catch (err: any) {
    return NextResponse.json({ ok: false, err: err?.message, cause: err?.cause?.message, log }, { status: 500 });
  }
}
