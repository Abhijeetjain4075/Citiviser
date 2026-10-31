-- 0014_private_host_authority_evidence.sql
--
-- Host-authority verification must be backed by a file in a private Storage
-- bucket and a private, append-only audit record. A bare admin-entered token
-- or boolean flag is not sufficient evidence.
--
-- This migration does not read or alter existing venue owners or verification
-- flags. Legacy published rows remain untouched for evidence-backed claim and
-- review. New verification/publication writes are guarded by the trigger below.

DO $storage_precondition$
BEGIN
  IF to_regclass('storage.buckets') IS NULL THEN
    RAISE EXCEPTION 'Supabase Storage is not enabled; enable Storage before applying migration 0014';
  END IF;
END
$storage_precondition$;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'venue-authority-evidence',
  'venue-authority-evidence',
  false,
  10485760,
  ARRAY['application/pdf', 'image/png', 'image/jpeg']::text[]
)
ON CONFLICT (id) DO UPDATE
SET
  name = EXCLUDED.name,
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE SCHEMA IF NOT EXISTS citiviser_private;
REVOKE ALL ON SCHEMA citiviser_private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA citiviser_private TO service_role;

CREATE TABLE citiviser_private.venue_authority_uploads (
  id text PRIMARY KEY,
  venue_id text NOT NULL REFERENCES public.venues(id) ON DELETE RESTRICT,
  owner_uid text NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  method text NOT NULL CHECK (method IN (
    'government_registry',
    'official_website',
    'authorization_document',
    'live_video',
    'phone_confirmed'
  )),
  object_path text NOT NULL UNIQUE,
  content_type text NOT NULL CHECK (content_type IN ('application/pdf', 'image/png', 'image/jpeg')),
  expected_size bigint NOT NULL CHECK (expected_size BETWEEN 1 AND 10485760),
  created_by text NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'expired', 'failed')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE INDEX venue_authority_uploads_expiry_idx
  ON citiviser_private.venue_authority_uploads (status, expires_at);

CREATE TABLE citiviser_private.venue_authority_evidence (
  id text PRIMARY KEY,
  upload_id text NOT NULL UNIQUE
    REFERENCES citiviser_private.venue_authority_uploads(id) ON DELETE RESTRICT,
  venue_id text NOT NULL REFERENCES public.venues(id) ON DELETE RESTRICT,
  owner_uid text NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  method text NOT NULL CHECK (method IN (
    'government_registry',
    'official_website',
    'authorization_document',
    'live_video',
    'phone_confirmed'
  )),
  object_path text NOT NULL UNIQUE,
  content_type text NOT NULL CHECK (content_type IN ('application/pdf', 'image/png', 'image/jpeg')),
  file_size bigint NOT NULL CHECK (file_size BETWEEN 1 AND 10485760),
  sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  reviewed_by text NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoked_by text REFERENCES public.users(id) ON DELETE RESTRICT,
  revocation_reason text CHECK (revocation_reason IS NULL OR revocation_reason IN (
    'ownership_changed',
    'business_mismatch',
    'evidence_expired',
    'risk_flag',
    'manual_recheck'
  )),
  CHECK ((revoked_at IS NULL AND revoked_by IS NULL AND revocation_reason IS NULL)
      OR (revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND revocation_reason IS NOT NULL))
);

-- One active evidence record is sufficient for a venue. Previous records are
-- retained after revocation and remain available to a restricted reviewer.
CREATE UNIQUE INDEX venue_authority_evidence_one_active_idx
  ON citiviser_private.venue_authority_evidence (venue_id)
  WHERE revoked_at IS NULL;
CREATE INDEX venue_authority_evidence_owner_idx
  ON citiviser_private.venue_authority_evidence (owner_uid, reviewed_at DESC);
CREATE INDEX venue_authority_evidence_reviewed_by_idx
  ON citiviser_private.venue_authority_evidence (reviewed_by, reviewed_at DESC);

ALTER TABLE citiviser_private.venue_authority_uploads ENABLE ROW LEVEL SECURITY;
ALTER TABLE citiviser_private.venue_authority_uploads FORCE ROW LEVEL SECURITY;
ALTER TABLE citiviser_private.venue_authority_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE citiviser_private.venue_authority_evidence FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  citiviser_private.venue_authority_uploads,
  citiviser_private.venue_authority_evidence
FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE
  citiviser_private.venue_authority_uploads,
  citiviser_private.venue_authority_evidence
TO service_role;

CREATE POLICY venue_authority_uploads_service_role_only
  ON citiviser_private.venue_authority_uploads
  FOR ALL TO service_role
  USING (true) WITH CHECK (true);
CREATE POLICY venue_authority_evidence_service_role_only
  ON citiviser_private.venue_authority_evidence
  FOR ALL TO service_role
  USING (true) WITH CHECK (true);

-- Defense in depth: even if another server-side code path attempts to set a
-- venue verified/published, Postgres requires an active evidence record for
-- the same venue AND the same current owner.
CREATE OR REPLACE FUNCTION citiviser_private.enforce_venue_authority_evidence()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, citiviser_private
AS $function$
BEGIN
  IF NEW.verified IS TRUE OR NEW.status = 'published' THEN
    IF NEW.owner_uid IS NULL OR NOT EXISTS (
      SELECT 1
      FROM citiviser_private.venue_authority_evidence evidence
      WHERE evidence.venue_id = NEW.id
        AND evidence.owner_uid = NEW.owner_uid
        AND evidence.revoked_at IS NULL
    ) THEN
      RAISE EXCEPTION 'A current private host-authority evidence record is required before verification or publication'
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END
$function$;

REVOKE ALL ON FUNCTION citiviser_private.enforce_venue_authority_evidence() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS venues_require_private_authority_evidence ON public.venues;
CREATE TRIGGER venues_require_private_authority_evidence
  BEFORE INSERT OR UPDATE OF status, verified, owner_uid
  ON public.venues
  FOR EACH ROW
  WHEN (NEW.verified IS TRUE OR NEW.status = 'published')
  EXECUTE FUNCTION citiviser_private.enforce_venue_authority_evidence();
