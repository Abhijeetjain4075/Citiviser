-- 0013_require_verified_venues_for_publication.sql
--
-- A public/bookable venue must have a real owner profile and an explicit
-- administrator-recorded host-authority review. Publication is not proof of
-- physical inspection, condition, prices, photos, amenities, safety or
-- availability.
--
-- NOT VALID is deliberate: production contains legacy published rows that are
-- ownerless and unverified. Preserve those records for evidence-backed claim
-- and moderation; do not auto-assign an owner or silently publish them. The
-- constraint is still enforced for every new or updated row after this
-- migration, while the application excludes all non-compliant legacy rows
-- from public directory, inquiry and payment flows.
DO $add_constraint$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conname = 'venues_published_requires_verified_owner'
       AND conrelid = 'public.venues'::regclass
  ) THEN
    ALTER TABLE public.venues
      ADD CONSTRAINT venues_published_requires_verified_owner
      CHECK (
        status <> 'published'
        OR (verified IS TRUE AND owner_uid IS NOT NULL)
      )
      NOT VALID;
  END IF;
END
$add_constraint$;

DO $verify_constraint$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conname = 'venues_published_requires_verified_owner'
       AND conrelid = 'public.venues'::regclass
       AND contype = 'c'
       AND NOT convalidated
  ) THEN
    RAISE EXCEPTION '0013 failed: publication verification constraint missing or unexpectedly validated';
  END IF;
END
$verify_constraint$;
