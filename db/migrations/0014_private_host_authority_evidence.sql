-- 0014_private_host_authority_evidence.sql
--
-- Host-authority verification must be backed by a file in a private Storage
-- bucket and a private, append-only audit record. A bare admin-entered token
-- or boolean flag is not sufficient evidence.
--
-- Legacy published rows remain untouched for evidence-backed claim and review.
-- New verification/publication writes are guarded by the trigger below.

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
SET name = EXCLUDED.name,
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
    'government_registry', 'official_website', 'authorization_document',
    'live_video', 'phone_confirmed'
  )),
  object_path text NOT NULL UNIQUE,
  content_type text NOT NULL CHECK (content_type IN ('application/pdf', 'image/png', 'image/jpeg')),
  expected_size bigint NOT NULL CHECK (expected_size BETWEEN 1 AND 10485760),
  created_by text NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'expired', 'failed')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CHECK ((status = 'completed' AND completed_at IS NOT NULL)
      OR (status <> 'completed' AND completed_at IS NULL))
);
CREATE INDEX venue_authority_uploads_expiry_idx
  ON citiviser_private.venue_authority_uploads (status, expires_at);

CREATE TABLE citiviser_private.venue_authority_evidence (
  id text PRIMARY KEY,
  upload_id text NOT NULL UNIQUE REFERENCES citiviser_private.venue_authority_uploads(id) ON DELETE RESTRICT,
  venue_id text NOT NULL REFERENCES public.venues(id) ON DELETE RESTRICT,
  owner_uid text NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  method text NOT NULL CHECK (method IN (
    'government_registry', 'official_website', 'authorization_document',
    'live_video', 'phone_confirmed'
  )),
  object_path text NOT NULL UNIQUE,
  content_type text NOT NULL CHECK (content_type IN ('application/pdf', 'image/png', 'image/jpeg')),
  file_size bigint NOT NULL CHECK (file_size BETWEEN 1 AND 10485760),
  sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}
  status text NOT NULL DEFAULT 'pending_review'
    CHECK (status IN ('pending_review', 'approved', 'rejected', 'revoked')),
  reviewed_by text REFERENCES public.users(id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  revoked_at timestamptz,
  revoked_by text REFERENCES public.users(id) ON DELETE RESTRICT,
  revocation_reason text CHECK (revocation_reason IS NULL OR revocation_reason IN (
    'ownership_changed', 'business_mismatch', 'evidence_expired',
    'risk_flag', 'manual_recheck'
  )),
  CHECK (
    (status = 'pending_review' AND reviewed_by IS NULL AND reviewed_at IS NULL
      AND revoked_at IS NULL AND revoked_by IS NULL AND revocation_reason IS NULL)
    OR
    (status IN ('approved', 'rejected') AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL
      AND revoked_at IS NULL AND revoked_by IS NULL AND revocation_reason IS NULL)
    OR
    (status = 'revoked' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL
      AND revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND revocation_reason IS NOT NULL)
  )
);
CREATE UNIQUE INDEX venue_authority_evidence_one_active_idx
  ON citiviser_private.venue_authority_evidence (venue_id)
  WHERE status IN ('pending_review', 'approved');
CREATE INDEX venue_authority_evidence_owner_idx
  ON citiviser_private.venue_authority_evidence (owner_uid, created_by, status);
CREATE INDEX venue_authority_evidence_reviewed_by_idx
  ON citiviser_private.venue_authority_evidence (reviewed_by, reviewed_at DESC)
  WHERE reviewed_by IS NOT NULL;

ALTER TABLE citiviser_private.venue_authority_uploads ENABLE ROW LEVEL SECURITY;
ALTER TABLE citiviser_private.venue_authority_uploads FORCE ROW LEVEL SECURITY;
ALTER TABLE citiviser_private.venue_authority_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE citiviser_private.venue_authority_evidence FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE citiviser_private.venue_authority_uploads,
  citiviser_private.venue_authority_evidence
FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE citiviser_private.venue_authority_uploads,
  citiviser_private.venue_authority_evidence TO service_role;

CREATE POLICY venue_authority_uploads_service_role_only
  ON citiviser_private.venue_authority_uploads
  FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY venue_authority_evidence_service_role_only
  ON citiviser_private.venue_authority_evidence
  FOR ALL TO service_role USING (true) WITH CHECK (true);

ALTER DEFAULT PRIVILEGES IN SCHEMA citiviser_private
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA citiviser_private
  GRANT SELECT, INSERT, UPDATE ON TABLES TO service_role;

CREATE OR REPLACE FUNCTION citiviser_private.enforce_venue_authority_evidence()
RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, citiviser_private
AS $function$
BEGIN
  IF NEW.verified IS TRUE OR NEW.status = 'published' THEN
    IF NEW.owner_uid IS NULL OR NOT EXISTS (
      SELECT 1 FROM citiviser_private.venue_authority_evidence evidence
      WHERE evidence.venue_id = NEW.id
        AND evidence.owner_uid = NEW.owner_uid
        AND evidence.status = 'approved'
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
  BEFORE INSERT OR UPDATE OF status, verified, owner_uid ON public.venues
  FOR EACH ROW
  WHEN (NEW.verified IS TRUE OR NEW.status = 'published')
  EXECUTE FUNCTION citiviser_private.enforce_venue_authority_evidence();

-- An upload row must already be marked completed, and every field copied into
-- an evidence row must match the server-validated upload metadata.
CREATE OR REPLACE FUNCTION citiviser_private.validate_venue_authority_evidence_upload()
RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, citiviser_private
AS $function$
DECLARE
  upload citiviser_private.venue_authority_uploads%ROWTYPE;
BEGIN
  SELECT * INTO upload
  FROM citiviser_private.venue_authority_uploads
  WHERE id = NEW.upload_id
  FOR KEY SHARE;

  IF NOT FOUND
     OR upload.status <> 'completed'
     OR upload.venue_id <> NEW.venue_id
     OR upload.owner_uid <> NEW.owner_uid
     OR upload.method <> NEW.method
     OR upload.object_path <> NEW.object_path
     OR upload.content_type <> NEW.content_type
     OR upload.expected_size <> NEW.file_size
     OR upload.created_by <> NEW.created_by THEN
    RAISE EXCEPTION 'Authority evidence must match a completed, server-validated upload'
      USING ERRCODE = '23514';
  END IF;
  IF NEW.status <> 'pending_review'
     OR NEW.reviewed_by IS NOT NULL
     OR NEW.reviewed_at IS NOT NULL
     OR NEW.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'New authority evidence must enter the pending_review state'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION citiviser_private.validate_venue_authority_evidence_upload() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER venue_authority_evidence_upload_matches
  BEFORE INSERT ON citiviser_private.venue_authority_evidence
  FOR EACH ROW EXECUTE FUNCTION citiviser_private.validate_venue_authority_evidence_upload();

CREATE OR REPLACE FUNCTION citiviser_private.protect_venue_authority_evidence()
RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, citiviser_private
AS $function$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.upload_id IS DISTINCT FROM OLD.upload_id
     OR NEW.venue_id IS DISTINCT FROM OLD.venue_id
     OR NEW.owner_uid IS DISTINCT FROM OLD.owner_uid
     OR NEW.method IS DISTINCT FROM OLD.method
     OR NEW.object_path IS DISTINCT FROM OLD.object_path
     OR NEW.content_type IS DISTINCT FROM OLD.content_type
     OR NEW.file_size IS DISTINCT FROM OLD.file_size
     OR NEW.sha256 IS DISTINCT FROM OLD.sha256
     OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
    RAISE EXCEPTION 'Venue authority evidence content is immutable; create a new record instead'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.status = 'pending_review'
     AND NEW.status IN ('approved', 'rejected')
     AND NEW.reviewed_by IS NOT NULL
     AND NEW.reviewed_at IS NOT NULL
     AND NEW.revoked_at IS NULL
     AND NEW.revoked_by IS NULL
     AND NEW.revocation_reason IS NULL
     AND NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by THEN
    RETURN NEW;
  END IF;

  IF OLD.status = 'approved'
     AND NEW.status = 'revoked'
     AND NEW.reviewed_by IS NOT DISTINCT FROM OLD.reviewed_by
     AND NEW.reviewed_at IS NOT DISTINCT FROM OLD.reviewed_at
     AND NEW.revoked_at IS NOT NULL
     AND NEW.revoked_by IS NOT NULL
     AND NEW.revocation_reason IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM public.venues venue
       WHERE venue.id = OLD.venue_id
         AND venue.status <> 'published'
         AND venue.verified IS FALSE
     ) THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Evidence state changes must follow pending_review -> approved/rejected -> revoked'
    USING ERRCODE = '23514';
END
$function$;
REVOKE ALL ON FUNCTION citiviser_private.protect_venue_authority_evidence() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER venue_authority_evidence_immutable
  BEFORE UPDATE ON citiviser_private.venue_authority_evidence
  FOR EACH ROW EXECUTE FUNCTION citiviser_private.protect_venue_authority_evidence();

CREATE OR REPLACE FUNCTION citiviser_private.protect_venue_authority_upload()
RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, citiviser_private
AS $function$
BEGIN
  IF OLD.status <> 'pending'
     OR NEW.id IS DISTINCT FROM OLD.id
     OR NEW.venue_id IS DISTINCT FROM OLD.venue_id
     OR NEW.owner_uid IS DISTINCT FROM OLD.owner_uid
     OR NEW.method IS DISTINCT FROM OLD.method
     OR NEW.object_path IS DISTINCT FROM OLD.object_path
     OR NEW.content_type IS DISTINCT FROM OLD.content_type
     OR NEW.expected_size IS DISTINCT FROM OLD.expected_size
     OR NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.status NOT IN ('completed', 'expired', 'failed') THEN
    RAISE EXCEPTION 'Venue authority upload is immutable except for one terminal status transition'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION citiviser_private.protect_venue_authority_upload() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER venue_authority_upload_immutable
  BEFORE UPDATE ON citiviser_private.venue_authority_uploads
  FOR EACH ROW EXECUTE FUNCTION citiviser_private.protect_venue_authority_upload();

CREATE OR REPLACE FUNCTION citiviser_private.prevent_owner_transfer_with_active_evidence()
RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, citiviser_private
AS $function$
BEGIN
  IF EXISTS (
    SELECT 1 FROM citiviser_private.venue_authority_evidence evidence
    WHERE evidence.venue_id = OLD.id
      AND evidence.owner_uid = OLD.owner_uid
      AND evidence.status IN ('pending_review', 'approved')
  ) THEN
    RAISE EXCEPTION 'Revoke the previous host-authority evidence before transferring venue ownership'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION citiviser_private.prevent_owner_transfer_with_active_evidence() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER venues_revoke_evidence_before_owner_transfer
  BEFORE UPDATE OF owner_uid ON public.venues
  FOR EACH ROW
  WHEN (NEW.owner_uid IS DISTINCT FROM OLD.owner_uid)
  EXECUTE FUNCTION citiviser_private.prevent_owner_transfer_with_active_evidence();
),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by text NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'pending_review'
    CHECK (status IN ('pending_review', 'approved', 'rejected', 'revoked')),
  reviewed_by text REFERENCES public.users(id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  revoked_at timestamptz,
  revoked_by text REFERENCES public.users(id) ON DELETE RESTRICT,
  revocation_reason text CHECK (revocation_reason IS NULL OR revocation_reason IN (
    'ownership_changed', 'business_mismatch', 'evidence_expired',
    'risk_flag', 'manual_recheck'
  )),
  CHECK (
    (status = 'pending_review' AND reviewed_by IS NULL AND reviewed_at IS NULL
      AND revoked_at IS NULL AND revoked_by IS NULL AND revocation_reason IS NULL)
    OR
    (status IN ('approved', 'rejected') AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL
      AND revoked_at IS NULL AND revoked_by IS NULL AND revocation_reason IS NULL)
    OR
    (status = 'revoked' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL
      AND revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND revocation_reason IS NOT NULL)
  )
);
CREATE UNIQUE INDEX venue_authority_evidence_one_active_idx
  ON citiviser_private.venue_authority_evidence (venue_id)
  WHERE status IN ('pending_review', 'approved');
CREATE INDEX venue_authority_evidence_owner_idx
  ON citiviser_private.venue_authority_evidence (owner_uid, created_by, status);
CREATE INDEX venue_authority_evidence_reviewed_by_idx
  ON citiviser_private.venue_authority_evidence (reviewed_by, reviewed_at DESC)
  WHERE reviewed_by IS NOT NULL;

ALTER TABLE citiviser_private.venue_authority_uploads ENABLE ROW LEVEL SECURITY;
ALTER TABLE citiviser_private.venue_authority_uploads FORCE ROW LEVEL SECURITY;
ALTER TABLE citiviser_private.venue_authority_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE citiviser_private.venue_authority_evidence FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE citiviser_private.venue_authority_uploads,
  citiviser_private.venue_authority_evidence
FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE citiviser_private.venue_authority_uploads,
  citiviser_private.venue_authority_evidence TO service_role;

CREATE POLICY venue_authority_uploads_service_role_only
  ON citiviser_private.venue_authority_uploads
  FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY venue_authority_evidence_service_role_only
  ON citiviser_private.venue_authority_evidence
  FOR ALL TO service_role USING (true) WITH CHECK (true);

ALTER DEFAULT PRIVILEGES IN SCHEMA citiviser_private
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA citiviser_private
  GRANT SELECT, INSERT, UPDATE ON TABLES TO service_role;

CREATE OR REPLACE FUNCTION citiviser_private.enforce_venue_authority_evidence()
RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, citiviser_private
AS $function$
BEGIN
  IF NEW.verified IS TRUE OR NEW.status = 'published' THEN
    IF NEW.owner_uid IS NULL OR NOT EXISTS (
      SELECT 1 FROM citiviser_private.venue_authority_evidence evidence
      WHERE evidence.venue_id = NEW.id
        AND evidence.owner_uid = NEW.owner_uid
        AND evidence.status = 'approved'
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
  BEFORE INSERT OR UPDATE OF status, verified, owner_uid ON public.venues
  FOR EACH ROW
  WHEN (NEW.verified IS TRUE OR NEW.status = 'published')
  EXECUTE FUNCTION citiviser_private.enforce_venue_authority_evidence();

-- An upload row must already be marked completed, and every field copied into
-- an evidence row must match the server-validated upload metadata.
CREATE OR REPLACE FUNCTION citiviser_private.validate_venue_authority_evidence_upload()
RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, citiviser_private
AS $function$
DECLARE
  upload citiviser_private.venue_authority_uploads%ROWTYPE;
BEGIN
  SELECT * INTO upload
  FROM citiviser_private.venue_authority_uploads
  WHERE id = NEW.upload_id
  FOR KEY SHARE;

  IF NOT FOUND
     OR upload.status <> 'completed'
     OR upload.venue_id <> NEW.venue_id
     OR upload.owner_uid <> NEW.owner_uid
     OR upload.method <> NEW.method
     OR upload.object_path <> NEW.object_path
     OR upload.content_type <> NEW.content_type
     OR upload.expected_size <> NEW.file_size
     OR upload.created_by <> NEW.created_by THEN
    RAISE EXCEPTION 'Authority evidence must match a completed, server-validated upload'
      USING ERRCODE = '23514';
  END IF;
  IF NEW.status <> 'pending_review'
     OR NEW.reviewed_by IS NOT NULL
     OR NEW.reviewed_at IS NOT NULL
     OR NEW.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'New authority evidence must enter the pending_review state'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION citiviser_private.validate_venue_authority_evidence_upload() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER venue_authority_evidence_upload_matches
  BEFORE INSERT ON citiviser_private.venue_authority_evidence
  FOR EACH ROW EXECUTE FUNCTION citiviser_private.validate_venue_authority_evidence_upload();

CREATE OR REPLACE FUNCTION citiviser_private.protect_venue_authority_evidence()
RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, citiviser_private
AS $function$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.upload_id IS DISTINCT FROM OLD.upload_id
     OR NEW.venue_id IS DISTINCT FROM OLD.venue_id
     OR NEW.owner_uid IS DISTINCT FROM OLD.owner_uid
     OR NEW.method IS DISTINCT FROM OLD.method
     OR NEW.object_path IS DISTINCT FROM OLD.object_path
     OR NEW.content_type IS DISTINCT FROM OLD.content_type
     OR NEW.file_size IS DISTINCT FROM OLD.file_size
     OR NEW.sha256 IS DISTINCT FROM OLD.sha256
     OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
    RAISE EXCEPTION 'Venue authority evidence content is immutable; create a new record instead'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.status = 'pending_review'
     AND NEW.status IN ('approved', 'rejected')
     AND NEW.reviewed_by IS NOT NULL
     AND NEW.reviewed_at IS NOT NULL
     AND NEW.revoked_at IS NULL
     AND NEW.revoked_by IS NULL
     AND NEW.revocation_reason IS NULL
     AND NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by THEN
    RETURN NEW;
  END IF;

  IF OLD.status = 'approved'
     AND NEW.status = 'revoked'
     AND NEW.reviewed_by IS NOT DISTINCT FROM OLD.reviewed_by
     AND NEW.reviewed_at IS NOT DISTINCT FROM OLD.reviewed_at
     AND NEW.revoked_at IS NOT NULL
     AND NEW.revoked_by IS NOT NULL
     AND NEW.revocation_reason IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM public.venues venue
       WHERE venue.id = OLD.venue_id
         AND venue.status <> 'published'
         AND venue.verified IS FALSE
     ) THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Evidence state changes must follow pending_review -> approved/rejected -> revoked'
    USING ERRCODE = '23514';
END
$function$;
REVOKE ALL ON FUNCTION citiviser_private.protect_venue_authority_evidence() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER venue_authority_evidence_immutable
  BEFORE UPDATE ON citiviser_private.venue_authority_evidence
  FOR EACH ROW EXECUTE FUNCTION citiviser_private.protect_venue_authority_evidence();

CREATE OR REPLACE FUNCTION citiviser_private.protect_venue_authority_upload()
RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, citiviser_private
AS $function$
BEGIN
  IF OLD.status <> 'pending'
     OR NEW.id IS DISTINCT FROM OLD.id
     OR NEW.venue_id IS DISTINCT FROM OLD.venue_id
     OR NEW.owner_uid IS DISTINCT FROM OLD.owner_uid
     OR NEW.method IS DISTINCT FROM OLD.method
     OR NEW.object_path IS DISTINCT FROM OLD.object_path
     OR NEW.content_type IS DISTINCT FROM OLD.content_type
     OR NEW.expected_size IS DISTINCT FROM OLD.expected_size
     OR NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.status NOT IN ('completed', 'expired', 'failed') THEN
    RAISE EXCEPTION 'Venue authority upload is immutable except for one terminal status transition'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION citiviser_private.protect_venue_authority_upload() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER venue_authority_upload_immutable
  BEFORE UPDATE ON citiviser_private.venue_authority_uploads
  FOR EACH ROW EXECUTE FUNCTION citiviser_private.protect_venue_authority_upload();

CREATE OR REPLACE FUNCTION citiviser_private.prevent_owner_transfer_with_active_evidence()
RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, citiviser_private
AS $function$
BEGIN
  IF EXISTS (
    SELECT 1 FROM citiviser_private.venue_authority_evidence evidence
    WHERE evidence.venue_id = OLD.id
      AND evidence.owner_uid = OLD.owner_uid
      AND evidence.status IN ('pending_review', 'approved')
  ) THEN
    RAISE EXCEPTION 'Revoke the previous host-authority evidence before transferring venue ownership'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION citiviser_private.prevent_owner_transfer_with_active_evidence() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER venues_revoke_evidence_before_owner_transfer
  BEFORE UPDATE OF owner_uid ON public.venues
  FOR EACH ROW
  WHEN (NEW.owner_uid IS DISTINCT FROM OLD.owner_uid)
  EXECUTE FUNCTION citiviser_private.prevent_owner_transfer_with_active_evidence();
