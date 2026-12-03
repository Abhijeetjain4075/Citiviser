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
-- holds only published, claimed, live rows — 1.7 MB for those 120,000 rows —
-- so it also stays far smaller than the table it accelerates.
--
-- The Drizzle migrator runs each file inside a transaction, so this cannot be
-- CONCURRENTLY. Building it on a huge live table would hold a SHARE lock that
-- blocks writes for the duration of the build. If venues is already large at
-- deploy time, build it out of band first:
--   CREATE INDEX CONCURRENTLY venues_public_directory_idx
--     ON public.venues USING btree (created_at DESC)
--     WHERE status = 'published' AND deleted_at IS NULL AND owner_uid IS NOT NULL;
-- This statement then finds it present and does nothing.

CREATE INDEX IF NOT EXISTS venues_public_directory_idx
  ON public.venues USING btree (created_at DESC)
  WHERE status = 'published' AND deleted_at IS NULL AND owner_uid IS NOT NULL;
