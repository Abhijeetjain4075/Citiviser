// scripts/public-visibility-inventory.mjs
//
// Read-only, aggregate-only inventory of public eligibility and the reasons a
// listing is suppressed. It never selects an id, name, owner or contact value.
// It runs one SELECT and no write, DDL or migration statement.
//
// Usage (requires a read-only connection):
//   DATABASE_URL=... node scripts/public-visibility-inventory.mjs
//
// The canonical predicate is repeated here only as SQL for reporting. If the
// predicate changes in db/repo/venues.ts, update this query in the same change
// and re-run db/repo/publicProjection.test.ts.
//
// Price and price unit are NOT eligibility facts (quote-led listings stay
// discoverable), so they are reported as separate informational counts.

import postgres from "postgres";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL is not set. No query was run.");
  process.exit(2);
}

let databaseHost = "(unparsed)";
let databaseName = "(unparsed)";
try {
  const parsed = new URL(databaseUrl);
  databaseHost = parsed.hostname || "(unparsed)";
  databaseName = parsed.pathname.replace(/^\//, "") || "(unparsed)";
} catch {
  console.error("DATABASE_URL is not a valid URL. No query was run.");
  process.exit(2);
}

const sql = postgres(databaseUrl, {
  max: 1,
  idle_timeout: 5,
  connect_timeout: 10,
  prepare: false,
});

const pricePattern = "^(?:0|[1-9][0-9]{0,9})(?:[.][0-9]{1,2})?$";
const units = ["day", "per_day", "night", "per_night", "event", "per_event", "hour", "per_hour"];

try {
  const [row] = await sql`
    SELECT
      count(*)::int AS total,
      count(*) FILTER (
        WHERE status = 'published'
          AND verified IS TRUE
          AND deleted_at IS NULL
          AND NULLIF(BTRIM(owner_uid), '') IS NOT NULL
          AND listing_type IN ('Venue', 'Stay')
      )::int AS eligible,
      count(*) FILTER (WHERE deleted_at IS NOT NULL)::int AS suppressed_deleted,
      count(*) FILTER (WHERE deleted_at IS NULL AND status <> 'published')::int AS suppressed_not_published,
      count(*) FILTER (WHERE deleted_at IS NULL AND status = 'published' AND verified IS NOT TRUE)::int AS suppressed_unverified,
      count(*) FILTER (
        WHERE deleted_at IS NULL AND status = 'published' AND verified IS TRUE
          AND NULLIF(BTRIM(owner_uid), '') IS NULL
      )::int AS suppressed_no_owner,
      count(*) FILTER (
        WHERE deleted_at IS NULL AND status = 'published' AND verified IS TRUE
          AND NULLIF(BTRIM(owner_uid), '') IS NOT NULL
          AND (listing_type IS NULL OR listing_type NOT IN ('Venue', 'Stay'))
      )::int AS suppressed_listing_type,
      count(*) FILTER (
        WHERE status = 'published'
          AND verified IS TRUE
          AND deleted_at IS NULL
          AND NULLIF(BTRIM(owner_uid), '') IS NOT NULL
          AND listing_type IN ('Venue', 'Stay')
          AND (price IS NULL OR price::text !~ ${pricePattern} OR (price::text ~ ${pricePattern} AND price::numeric <= 0))
      )::int AS eligible_price_unknown,
      count(*) FILTER (
        WHERE status = 'published'
          AND verified IS TRUE
          AND deleted_at IS NULL
          AND NULLIF(BTRIM(owner_uid), '') IS NOT NULL
          AND listing_type IN ('Venue', 'Stay')
          AND LOWER(BTRIM(COALESCE(price_unit, ''))) NOT IN ${sql(units)}
      )::int AS eligible_unit_unknown
    FROM venues
  `;

  // A reporting query the caller cannot run means the database is
  // unreachable or unreadable; say so instead of printing zeros.
  if (!row || typeof row.total !== "number") {
    console.error("No aggregate row returned. Inventory is NOT VERIFIED.");
    process.exitCode = 1;
  } else {
    console.log(JSON.stringify({
      measuredAt: new Date().toISOString(),
      source: "public.venues",
      databaseHost,
      databaseName,
      note: "Reasons overlap. eligible is the authoritative public count. eligible_price_unknown and eligible_unit_unknown are informational and do not reduce eligible.",
      ...row,
      suppressedTotal: row.total - row.eligible,
    }, null, 2));
  }
} catch (error) {
  console.error("Inventory query failed. Inventory is NOT VERIFIED.");
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
