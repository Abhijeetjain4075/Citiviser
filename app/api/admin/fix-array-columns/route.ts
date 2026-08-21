// app/api/admin/fix-array-columns/route.ts
//
// One-shot: convert the jsonb array columns to text[].
//
// The original migration created several columns as jsonb when the
// Drizzle schema declared them as text[]. The same bug struck
// seo_keywords earlier (see /api/admin/fix-seo-keywords-column).
// This script fixes the other three:
//   • venues.images     — array of image URLs
//   • venues.amenities  — array of amenity strings
//   • venues.rules      — array of rule strings
//
// Postgres doesn't allow a subquery in a USING clause for ALTER
// COLUMN TYPE, so we do the round-trip: add a new column, backfill
// from jsonb, drop the old, rename.

import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { sql } from "drizzle-orm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Col = { table: string; col: string; defaultArr: string };

const COLUMNS: Col[] = [
  { table: "venues", col: "images",    defaultArr: "'{}'" },
  { table: "venues", col: "amenities", defaultArr: "'{}'" },
  { table: "venues", col: "rules",     defaultArr: "'{}'" },
];

export async function GET() {
  const db = getDb();
  const log: string[] = [];
  try {
    for (const { table, col, defaultArr } of COLUMNS) {
      const newCol = `${col}_new`;
      await db.execute(sql.raw(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${newCol} text[]`));
      log.push(`${table}.${col}: added ${newCol} text[]`);

      await db.execute(sql.raw(`
        UPDATE ${table} SET ${newCol} =
          CASE
            WHEN ${col} IS NULL THEN NULL
            WHEN jsonb_typeof(${col}) = 'array' THEN
              ARRAY(SELECT jsonb_array_elements_text(${col}))
            WHEN jsonb_typeof(${col}) = 'string' THEN
              ARRAY[${col} #>> '{}']
            ELSE ARRAY[]::text[]
          END
      `));
      log.push(`${table}.${col}: backfilled ${newCol}`);

      await db.execute(sql.raw(`ALTER TABLE ${table} DROP COLUMN ${col}`));
      log.push(`${table}.${col}: dropped old jsonb`);

      await db.execute(sql.raw(`ALTER TABLE ${table} RENAME COLUMN ${newCol} TO ${col}`));
      log.push(`${table}.${col}: renamed ${newCol} → ${col}`);

      await db.execute(sql.raw(`ALTER TABLE ${table} ALTER COLUMN ${col} SET DEFAULT ${defaultArr}::text[]`));
      log.push(`${table}.${col}: set default ${defaultArr}`);
    }
    return NextResponse.json({ ok: true, log });
  } catch (err: any) {
    return NextResponse.json({ ok: false, err: err?.message, cause: err?.cause?.message, log }, { status: 500 });
  }
}
