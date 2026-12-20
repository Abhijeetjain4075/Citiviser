-- 0019_identity_mapping_uniqueness.sql
--
-- Enforce the identity invariant at the database boundary:
--   one Supabase Auth UID   -> at most one public.users profile
--   one normalized email    -> at most one public.users profile
--
-- The application mirror (lib/supabase/mirror.ts) already fails closed on
-- ambiguity. A non-unique index left a concurrent insert free to create a
-- second profile for the same UID, and the raw unique email index allowed
-- case/whitespace variants of one address. These two partial unique indexes
-- close both races.
--
-- Forward-only. There is no down migration: dropping the indexes would make
-- the application invariant unenforced again. If a preflight finds existing
-- ambiguity the migration aborts before changing anything; the owner must run
-- the reviewed identity reconciliation procedure (docs/IDENTITY_MIGRATION_RUNBOOK.md)
-- first. It never chooses a winning profile and never merges or deletes rows.

DO $$
DECLARE
  duplicate_uid_groups integer;
  duplicate_email_groups integer;
BEGIN
  SELECT count(*) INTO duplicate_uid_groups
  FROM (
    SELECT BTRIM(supabase_uid)
    FROM public.users
    WHERE supabase_uid IS NOT NULL AND BTRIM(supabase_uid) <> ''
    GROUP BY BTRIM(supabase_uid)
    HAVING count(*) > 1
  ) duplicates;

  IF duplicate_uid_groups > 0 THEN
    RAISE EXCEPTION
      'identity preflight: % Supabase UID value(s) are attached to more than one profile. Reconcile the crosswalk before applying this migration.',
      duplicate_uid_groups
      USING ERRCODE = '23505';
  END IF;

  SELECT count(*) INTO duplicate_email_groups
  FROM (
    SELECT lower(BTRIM(email))
    FROM public.users
    WHERE email IS NOT NULL AND BTRIM(email) <> ''
    GROUP BY lower(BTRIM(email))
    HAVING count(*) > 1
  ) duplicates;

  IF duplicate_email_groups > 0 THEN
    RAISE EXCEPTION
      'identity preflight: % email value(s) are claimed by more than one profile. Reconcile the crosswalk before applying this migration.',
      duplicate_email_groups
      USING ERRCODE = '23505';
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS users_supabase_uid_unique_idx
  ON public.users (BTRIM(supabase_uid))
  WHERE supabase_uid IS NOT NULL AND BTRIM(supabase_uid) <> '';

CREATE UNIQUE INDEX IF NOT EXISTS users_email_normalized_unique_idx
  ON public.users (lower(BTRIM(email)))
  WHERE email IS NOT NULL AND BTRIM(email) <> '';
