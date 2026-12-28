-- 0023_venue_verification_review.sql
--
-- One row per human decision about one verification fact. The eight facts in
-- lib/verification.ts are separate on purpose: email confirmation, property
-- existence, listing review, ownership authority, delegated authority,
-- physical inspection, image rights and payment verification are different
-- claims and must never collapse into one "verified" badge.
--
-- Evidence model:
--   * Citiviser does not store the evidence document. It stores the evidence
--     TYPE and an internal CASE REFERENCE.
--   * case_reference is restricted to administrators and is purged after the
--     documented retention window (lib/retention.ts). The decision, reviewer,
--     date and fact remain for audit.
--   * payment_verification and account_email can never be approved by an
--     administrator.
--
-- Forward-only. This file does not run against production in this task.

CREATE TABLE IF NOT EXISTS public.venue_verifications (
  id                    text PRIMARY KEY NOT NULL,
  venue_id              text NOT NULL REFERENCES public.venues(id) ON DELETE CASCADE,
  fact                  text NOT NULL,
  status                text NOT NULL,
  evidence_type         text,
  case_reference        text,
  reviewer_uid          text REFERENCES public.users(id) ON DELETE SET NULL,
  reviewer_email        text,
  reviewed_at           timestamp with time zone,
  decision_reason       text,
  recheck_at            timestamp with time zone,
  second_reviewer_uid   text REFERENCES public.users(id) ON DELETE SET NULL,
  second_reviewed_at    timestamp with time zone,
  evidence_purged_at    timestamp with time zone,
  created_at            timestamp with time zone NOT NULL DEFAULT now(),
  updated_at            timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT venue_verifications_fact_valid CHECK (fact IN (
    'account_email', 'property_existence', 'listing_information',
    'ownership_authority', 'delegated_authority', 'physical_inspection',
    'image_rights', 'payment_verification'
  )),
  CONSTRAINT venue_verifications_status_valid CHECK (status IN (
    'pending_review', 'approved', 'rejected', 'revoked', 'expired'
  )),
  CONSTRAINT venue_verifications_never_self_approved CHECK (
    status <> 'approved' OR fact NOT IN ('account_email', 'payment_verification')
  ),
  CONSTRAINT venue_verifications_approved_complete CHECK (
    status <> 'approved' OR (
      evidence_type IS NOT NULL
      AND case_reference IS NOT NULL
      AND reviewer_uid IS NOT NULL
      AND reviewed_at IS NOT NULL
      AND recheck_at IS NOT NULL
      AND decision_reason IS NOT NULL
      AND char_length(btrim(decision_reason)) >= 20
    )
  ),
  CONSTRAINT venue_verifications_case_reference_format CHECK (
    case_reference IS NULL OR (
      case_reference ~ '^[A-Za-z0-9][A-Za-z0-9._:/-]{5,159}$'
      AND case_reference NOT LIKE '%://%'
    )
  ),
  CONSTRAINT venue_verifications_second_reviewer_distinct CHECK (
    second_reviewer_uid IS NULL OR reviewer_uid IS NULL OR second_reviewer_uid <> reviewer_uid
  ),
  CONSTRAINT venue_verifications_reason_length CHECK (
    decision_reason IS NULL OR char_length(decision_reason) <= 1200
  )
);

-- Only one current approval per fact. A new decision revokes the old row.
CREATE UNIQUE INDEX IF NOT EXISTS venue_verifications_one_current_idx
  ON public.venue_verifications (venue_id, fact)
  WHERE status = 'approved';

CREATE INDEX IF NOT EXISTS venue_verifications_venue_idx
  ON public.venue_verifications (venue_id, created_at DESC);

CREATE INDEX IF NOT EXISTS venue_verifications_recheck_idx
  ON public.venue_verifications (recheck_at)
  WHERE status = 'approved';

COMMENT ON TABLE public.venue_verifications IS
  'Append-only human decisions about one verification fact. Evidence documents are not stored.';
COMMENT ON COLUMN public.venue_verifications.case_reference IS
  'Internal case reference for reviewed evidence. Restricted to administrators and purged after 365 days.';
COMMENT ON COLUMN public.venue_verifications.evidence_type IS
  'Which kind of evidence was reviewed. The document itself is not retained.';

-- Appeal, dispute and suspension cases. Evidence is preserved when a listing
-- is suspended; only public visibility changes.
CREATE TABLE IF NOT EXISTS public.venue_trust_cases (
  id                    text PRIMARY KEY NOT NULL,
  venue_id              text NOT NULL REFERENCES public.venues(id) ON DELETE CASCADE,
  kind                  text NOT NULL,
  status                text NOT NULL DEFAULT 'open',
  opened_by_uid         text REFERENCES public.users(id) ON DELETE SET NULL,
  summary               text NOT NULL,
  assigned_reviewer_uid text REFERENCES public.users(id) ON DELETE SET NULL,
  resolution_reason     text,
  opened_at             timestamp with time zone NOT NULL DEFAULT now(),
  resolved_at           timestamp with time zone,
  created_at            timestamp with time zone NOT NULL DEFAULT now(),
  updated_at            timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT venue_trust_cases_kind_valid CHECK (kind IN ('appeal', 'dispute', 'suspension')),
  CONSTRAINT venue_trust_cases_status_valid CHECK (status IN (
    'open', 'under_review', 'upheld', 'rejected', 'withdrawn'
  )),
  CONSTRAINT venue_trust_cases_summary_length CHECK (
    char_length(btrim(summary)) BETWEEN 20 AND 500
  ),
  CONSTRAINT venue_trust_cases_resolution_complete CHECK (
    status NOT IN ('upheld', 'rejected') OR (
      resolution_reason IS NOT NULL
      AND char_length(btrim(resolution_reason)) >= 20
      AND resolved_at IS NOT NULL
    )
  )
);

CREATE INDEX IF NOT EXISTS venue_trust_cases_venue_idx
  ON public.venue_trust_cases (venue_id, created_at DESC);

CREATE INDEX IF NOT EXISTS venue_trust_cases_open_idx
  ON public.venue_trust_cases (status, created_at)
  WHERE status IN ('open', 'under_review');

COMMENT ON TABLE public.venue_trust_cases IS
  'Appeal, dispute and suspension cases. Suspension keeps every verification row and moderation event.';

-- These tables are server-only. No browser role receives any privilege.
ALTER TABLE public.venue_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.venue_trust_cases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.venue_verifications FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.venue_trust_cases FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.venue_verifications TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.venue_trust_cases TO service_role;
