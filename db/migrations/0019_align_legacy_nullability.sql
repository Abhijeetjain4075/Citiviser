-- 0019_align_legacy_nullability
--
-- Production was created from a pre-Drizzle schema. Four columns are nullable
-- there, while db/schema declares them NOT NULL and a fresh replay already
-- creates them NOT NULL:
--   blogs.ai_generated        (boolean, default false)
--   blogs.view_count          (integer, default 0)
--   bookings.platform_fee     (integer, default 0)
--   leads.read_by_host        (boolean, default false)
--
-- Effect: a Drizzle type says "never null" but production can store NULL.
-- This migration closes that gap without touching row values.
--
-- Forward-only. No down migration: the reverse (DROP NOT NULL) is a widening,
-- loses no data, and should be a new forward migration if ever needed.
--
-- Replay policy: every block is guarded, so a second execution is a no-op.
-- Preflight: refuses before any DDL if a NULL value exists. Backfill is a
-- data decision and needs a separate, approved statement; the command is
-- documented in BACKUP_... / the migration report, not run here.
-- Locks: SET NOT NULL takes ACCESS EXCLUSIVE on the table for the duration of
-- the check. Verified rows: blogs 122, bookings 0, leads 0 (20 Dec 2026).

DO $preflight$
DECLARE
  bad_blogs bigint;
  bad_bookings bigint;
  bad_leads bigint;
BEGIN
  SELECT count(*) INTO bad_blogs
    FROM public.blogs
   WHERE ai_generated IS NULL OR view_count IS NULL;
  SELECT count(*) INTO bad_bookings
    FROM public.bookings
   WHERE platform_fee IS NULL;
  SELECT count(*) INTO bad_leads
    FROM public.leads
   WHERE read_by_host IS NULL;

  IF bad_blogs + bad_bookings + bad_leads > 0 THEN
    RAISE EXCEPTION
      '0019 preflight refused: NULL rows found (blogs=%, bookings=%, leads=%); backfill explicitly before enforcing NOT NULL',
      bad_blogs, bad_bookings, bad_leads;
  END IF;
END
$preflight$;
--> statement-breakpoint
DO $apply_blogs$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'blogs'
       AND column_name = 'ai_generated' AND is_nullable = 'YES'
  ) THEN
    ALTER TABLE public.blogs ALTER COLUMN ai_generated SET NOT NULL;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'blogs'
       AND column_name = 'view_count' AND is_nullable = 'YES'
  ) THEN
    ALTER TABLE public.blogs ALTER COLUMN view_count SET NOT NULL;
  END IF;
END
$apply_blogs$;
--> statement-breakpoint
DO $apply_bookings$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'bookings'
       AND column_name = 'platform_fee' AND is_nullable = 'YES'
  ) THEN
    ALTER TABLE public.bookings ALTER COLUMN platform_fee SET NOT NULL;
  END IF;
END
$apply_bookings$;
--> statement-breakpoint
DO $apply_leads$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'leads'
       AND column_name = 'read_by_host' AND is_nullable = 'YES'
  ) THEN
    ALTER TABLE public.leads ALTER COLUMN read_by_host SET NOT NULL;
  END IF;
END
$apply_leads$;
