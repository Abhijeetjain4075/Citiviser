-- Migration 0016 behavior test: MCP inquiry creation must reject a listing
-- whose owner is a host by role/flag but has not verified their email.
-- The same listing becomes eligible after verified email is explicitly set.
BEGIN;

INSERT INTO public.users (
  id, supabase_uid, email, role, is_host, email_verified
) VALUES
  (
    'mcp-owner-gate-guest',
    'mcp-owner-gate-guest',
    'mcp-owner-gate-guest@example.test',
    'customer',
    false,
    true
  ),
  (
    'mcp-owner-gate-host',
    'mcp-owner-gate-host',
    'mcp-owner-gate-host@example.test',
    'host',
    true,
    false
  );

INSERT INTO public.venues (
  id, property_name, property_type, slug, price, status, verified, owner_uid
) VALUES (
  'mcp-owner-gate-venue',
  'MCP owner gate behavior test',
  'Other',
  'mcp-owner-gate-behavior-test',
  1000.00,
  'published',
  true,
  'mcp-owner-gate-host'
);

SET LOCAL ROLE service_role;

DO $test$
DECLARE
  v_result jsonb;
  v_event_date text := to_char(
    (now() AT TIME ZONE 'Asia/Kolkata')::date + 30,
    'YYYY-MM-DD'
  );
  v_lead_count integer;
BEGIN
  v_result := public.mcp_create_inquiry(
    'mcp-owner-gate-guest',
    'mcp-owner-gate-guest@example.test',
    'mcp-owner-gate-venue',
    'Test Guest',
    '9876543210',
    v_event_date,
    2,
    'MCP owner-gate test',
    NULL
  );

  IF v_result->>'ok' IS DISTINCT FROM 'false' THEN
    RAISE EXCEPTION
      '0016 accepted an inquiry for an unverified listing owner: %',
      v_result;
  END IF;

  SELECT count(*) INTO v_lead_count
    FROM public.leads
   WHERE venue_id = 'mcp-owner-gate-venue';
  IF v_lead_count <> 0 THEN
    RAISE EXCEPTION
      '0016 created a lead for an unverified listing owner';
  END IF;

  UPDATE public.users
     SET email_verified = true
   WHERE id = 'mcp-owner-gate-host'
     AND supabase_uid = 'mcp-owner-gate-host';

  v_result := public.mcp_create_inquiry(
    'mcp-owner-gate-guest',
    'mcp-owner-gate-guest@example.test',
    'mcp-owner-gate-venue',
    'Test Guest',
    '9876543210',
    v_event_date,
    2,
    'MCP owner-gate test',
    NULL
  );

  IF v_result->>'ok' IS DISTINCT FROM 'true'
     OR coalesce(v_result->>'leadId', '') = '' THEN
    RAISE EXCEPTION
      '0016 rejected an inquiry for a canonical verified host owner: %',
      v_result;
  END IF;

  SELECT count(*) INTO v_lead_count
    FROM public.leads
   WHERE id = v_result->>'leadId'
     AND venue_id = 'mcp-owner-gate-venue'
     AND guest_uid = 'mcp-owner-gate-guest'
     AND owner_uid = 'mcp-owner-gate-host';
  IF v_lead_count <> 1 THEN
    RAISE EXCEPTION
      '0016 successful inquiry did not persist the expected guest/host relationship';
  END IF;
END
$test$;

ROLLBACK;
