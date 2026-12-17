BEGIN;

INSERT INTO public.users (
  id, supabase_uid, role, is_host, email_verified
) VALUES (
  'mcp-claim-test-user', 'mcp-claim-test-user', 'customer', false, true
);

INSERT INTO public.venues (
  id, property_name, property_type, slug, price, status, verified
) VALUES (
  'mcp-claim-test-venue',
  'MCP claim migration test listing',
  'Other',
  'mcp-claim-test-listing',
  1000.00,
  'unclaimed',
  false
);

SET LOCAL ROLE service_role;

DO $test$
DECLARE
  v_result jsonb;
  v_second jsonb;
  v_venue public.venues%ROWTYPE;
  v_moderation_count integer;
  v_audit_count integer;
BEGIN
  v_result := public.mcp_request_venue_claim(
    'mcp-claim-test-user',
    'claim-test@example.test',
    'mcp-claim-test-venue',
    'owner',
    true
  );

  IF v_result->>'ok' IS DISTINCT FROM 'true'
     OR v_result->>'status' IS DISTINCT FROM 'submitted'
     OR v_result->>'ownershipTransferred' IS DISTINCT FROM 'false'
     OR coalesce(v_result->>'requestId', '') = '' THEN
    RAISE EXCEPTION '0014 claim request did not return the expected request-only result: %', v_result;
  END IF;

  SELECT * INTO v_venue
    FROM public.venues
   WHERE id = 'mcp-claim-test-venue';
  IF v_venue.owner_uid IS NOT NULL
     OR v_venue.status::text IS DISTINCT FROM 'unclaimed'
     OR v_venue.verified IS TRUE THEN
    RAISE EXCEPTION '0014 claim request unexpectedly changed listing ownership/publication state';
  END IF;

  SELECT count(*) INTO v_moderation_count
    FROM public.moderation_logs
   WHERE id = v_result->>'requestId'
     AND type = 'venue_claim_request'
     AND doc_id = 'mcp-claim-test-venue'
     AND author_uid = 'mcp-claim-test-user'
     AND decision = 'submitted';
  SELECT count(*) INTO v_audit_count
    FROM public.audit_log
   WHERE action = 'venue.claim.requested'
     AND target_type = 'venue'
     AND target_id = 'mcp-claim-test-venue'
     AND actor_uid = 'mcp-claim-test-user'
     AND metadata->>'requestId' = v_result->>'requestId'
     AND metadata->>'ownershipTransferred' = 'false';

  IF v_moderation_count <> 1 OR v_audit_count <> 1 THEN
    RAISE EXCEPTION '0014 claim request did not atomically create request/audit events';
  END IF;

  v_second := public.mcp_request_venue_claim(
    'mcp-claim-test-user',
    'claim-test@example.test',
    'mcp-claim-test-venue',
    'owner',
    true
  );
  IF v_second->>'ok' IS DISTINCT FROM 'false'
     OR v_second->>'error' NOT LIKE '%already under review%' THEN
    RAISE EXCEPTION '0014 duplicate pending claim request was not rejected: %', v_second;
  END IF;

  v_second := public.mcp_request_venue_claim(
    'mcp-claim-test-user',
    'claim-test@example.test',
    'mcp-claim-test-venue',
    'property_manager',
    true
  );
  IF v_second->>'ok' IS DISTINCT FROM 'false' THEN
    RAISE EXCEPTION '0014 non-owner claim relationship was accepted';
  END IF;
END
$test$;

ROLLBACK;
