-- Migration 0017 behavior test for the Supabase Custom Access Token Hook.
-- Only enabled, exact MCP OAuth client IDs are resource-bound. All unrelated
-- sessions and clients preserve their original audience. Entire test rolls back.

BEGIN;

INSERT INTO public.citiviser_mcp_oauth_resource_clients (client_id, enabled)
VALUES
  ('citiviser-test-mcp-client-enabled', true),
  ('citiviser-test-mcp-client-disabled', false);

SET LOCAL ROLE supabase_auth_admin;

DO $test$
DECLARE
  v_enabled jsonb;
  v_refresh jsonb;
  v_unlisted jsonb;
  v_disabled jsonb;
  v_no_client jsonb;
  v_password_with_client jsonb;
  v_resource text :=
    'https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp';
BEGIN
  v_enabled := public.citiviser_mcp_access_token_hook(
    jsonb_build_object(
      'authentication_method', 'oauth',
      'user_id', '00000000-0000-0000-0000-000000000001',
      'claims', jsonb_build_object(
        'aud', 'authenticated',
        'sub', '00000000-0000-0000-0000-000000000001',
        'role', 'authenticated',
        'client_id', 'citiviser-test-mcp-client-enabled',
        'email', 'guest@example.test',
        'exp', 2000000000
      )
    )
  );

  IF v_enabled->'claims'->>'aud' IS DISTINCT FROM v_resource THEN
    RAISE EXCEPTION '0017 did not bind enabled MCP client to resource audience: %', v_enabled;
  END IF;
  IF v_enabled->'claims'->>'sub' IS DISTINCT FROM '00000000-0000-0000-0000-000000000001'
     OR v_enabled->'claims'->>'role' IS DISTINCT FROM 'authenticated'
     OR v_enabled->'claims'->>'client_id' IS DISTINCT FROM 'citiviser-test-mcp-client-enabled'
     OR v_enabled->'claims'->>'email' IS DISTINCT FROM 'guest@example.test'
     OR v_enabled->'claims'->>'exp' IS DISTINCT FROM '2000000000' THEN
    RAISE EXCEPTION '0017 modified or dropped unrelated JWT claims: %', v_enabled;
  END IF;

  -- Refresh-token issuance must preserve the same resource binding.
  v_refresh := public.citiviser_mcp_access_token_hook(
    jsonb_build_object(
      'authentication_method', 'token_refresh',
      'user_id', '00000000-0000-0000-0000-000000000001',
      'claims', jsonb_build_object(
        'aud', 'authenticated',
        'sub', '00000000-0000-0000-0000-000000000001',
        'role', 'authenticated',
        'client_id', 'citiviser-test-mcp-client-enabled'
      )
    )
  );
  IF v_refresh->'claims'->>'aud' IS DISTINCT FROM v_resource THEN
    RAISE EXCEPTION '0017 failed to retain resource audience on token refresh: %', v_refresh;
  END IF;

  v_unlisted := public.citiviser_mcp_access_token_hook(
    jsonb_build_object(
      'authentication_method', 'oauth',
      'claims', jsonb_build_object(
        'aud', 'authenticated',
        'client_id', 'unlisted-client'
      )
    )
  );
  IF v_unlisted->'claims'->>'aud' IS DISTINCT FROM 'authenticated' THEN
    RAISE EXCEPTION '0017 changed the audience for an unlisted OAuth client';
  END IF;

  v_disabled := public.citiviser_mcp_access_token_hook(
    jsonb_build_object(
      'authentication_method', 'oauth',
      'claims', jsonb_build_object(
        'aud', 'authenticated',
        'client_id', 'citiviser-test-mcp-client-disabled'
      )
    )
  );
  IF v_disabled->'claims'->>'aud' IS DISTINCT FROM 'authenticated' THEN
    RAISE EXCEPTION '0017 changed the audience for a disabled OAuth client';
  END IF;

  v_no_client := public.citiviser_mcp_access_token_hook(
    jsonb_build_object(
      'authentication_method', 'password',
      'claims', jsonb_build_object(
        'aud', 'authenticated',
        'sub', '00000000-0000-0000-0000-000000000002'
      )
    )
  );
  IF v_no_client->'claims'->>'aud' IS DISTINCT FROM 'authenticated' THEN
    RAISE EXCEPTION '0017 changed the audience for a normal website sign-in';
  END IF;

  -- A non-OAuth method must keep the original audience even if a client_id
  -- value is present in its claims.
  v_password_with_client := public.citiviser_mcp_access_token_hook(
    jsonb_build_object(
      'authentication_method', 'password',
      'claims', jsonb_build_object(
        'aud', 'authenticated',
        'sub', '00000000-0000-0000-0000-000000000003',
        'client_id', 'citiviser-test-mcp-client-enabled'
      )
    )
  );
  IF v_password_with_client->'claims'->>'aud' IS DISTINCT FROM 'authenticated' THEN
    RAISE EXCEPTION '0017 changed the audience for a non-OAuth method carrying client_id';
  END IF;
END
$test$;

RESET ROLE;
ROLLBACK;
