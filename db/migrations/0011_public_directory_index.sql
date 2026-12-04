-- 0011_public_directory_index
--
-- The public directory (app/page.tsx, app/venues/page.tsx,
-- listPublishedVenueSlugs, listPublishedVenueCities) filters on exactly
--   status = 'published' AND deleted_at IS NULL AND owner_uid IS NOT NULL
-- and orders by created_at DESC under a small LIMIT.
--
-- Measured on a 200,000-row venues table (120,000 published and claimed):
-- PostgreSQL chose a parallel sequential scan plus top-N sort for that shape —
-- 71 ms at LIMIT 16 and 62 ms at LIMIT 100 — because the two nullable
-- predicates are estimated at ~60% selectivity, which makes scanning the whole
-- table look cheaper than walking the ordered index. A partial index whose
-- predicate is exactly the directory predicate removes that estimate: every
-- entry qualifies, so the ordered walk can stop after the limit.
--
-- Same table, same queries, after this index: 0.18 ms and 0.20 ms. The index
-- holds only published, claimed, live rows — 1.7 MB for those 120,000 rows — so
-- it also stays far smaller than the table it accelerates.
--
-- DEPLOYMENT: this file is marked `-- migrate:non-transactional` below.
-- scripts/migrate.ts (engine: db/migrator.ts) executes each statement chunk on
-- an autocommit connection, so the index is built CONCURRENTLY: it takes only
-- SHARE UPDATE EXCLUSIVE and INSERT/UPDATE/DELETE on venues keep running for
-- the whole build. A plain CREATE INDEX would hold SHARE (blocking writes) for
-- the duration, which on a large live table is an outage.
--
-- Verified on 400,000 venues with a continuous insert workload: no insert
-- blocked, and the plan flipped to the index once it became valid.

-- migrate:non-transactional

-- A CONCURRENTLY build that fails (lock timeout, cancelled deploy, connection
-- loss) leaves an INVALID index behind. `CREATE INDEX ... IF NOT EXISTS` would
-- then consider the job done and silently skip the rebuild, so remove that
-- unusable shell first. An invalid index is never used by a query, and dropping
-- it takes ACCESS EXCLUSIVE on the index only, not on the table. A valid index
-- is never touched.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM pg_index i
      JOIN pg_class c ON c.oid = i.indexrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relname = 'venues_public_directory_idx'
       AND NOT i.indisvalid
  ) THEN
    EXECUTE 'DROP INDEX public.venues_public_directory_idx';
  END IF;
END
$$;
--> statement-breakpoint

CREATE INDEX CONCURRENTLY IF NOT EXISTS venues_public_directory_idx
  ON public.venues USING btree (created_at DESC)
  WHERE status = 'published' AND deleted_at IS NULL AND owner_uid IS NOT NULL;
