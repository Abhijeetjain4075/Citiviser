-- 0018_mcp_project_bound_oauth_resource_audience.sql
-- Make the Custom Access Token Hook environment-bound. A signed Supabase Auth
-- issuer identifies the project which issued the token; derive the MCP resource
-- URI from that issuer rather than embedding the Production project URL.
--
-- This is a forward-only correction to 0017. It preserves the exact client
-- allowlist, authentication-method filter, claims and restricted grants.

CREATE OR REPLACE FUNCTION public.citiviser_mcp_access_token_hook(event jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_claims jsonb;
  v_authentication_method text;
  v_client_id text;
  v_issuer text;
  v_resource_uri text;
  v_allowlisted boolean := false;
BEGIN
  v_claims := event -> 'claims';

  IF jsonb_typeof(v_claims) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Citiviser MCP access-token hook received invalid claims';
  END IF;

  v_authentication_method := event ->> 'authentication_method';
  IF v_authentication_method IS NULL OR v_authentication_method NOT IN (
    'oauth',
    'oauth_provider/authorization_code',
    'token_refresh'
  ) THEN
    RETURN jsonb_build_object('claims', v_claims);
  END IF;

  v_client_id := v_claims ->> 'client_id';

  IF v_client_id IS NOT NULL
     AND char_length(v_client_id) BETWEEN 1 AND 2048
     AND v_client_id = btrim(v_client_id) THEN
    SELECT EXISTS (
      SELECT 1
        FROM public.citiviser_mcp_oauth_resource_clients c
       WHERE c.client_id = v_client_id
         AND c.enabled IS TRUE
    ) INTO v_allowlisted;
  END IF;

  IF v_allowlisted THEN
    v_issuer := v_claims ->> 'iss';

    -- Accept only the canonical HTTPS issuer form used by Supabase-hosted
    -- projects. The iss value is part of the Auth-issued signed token claims;
    -- rejecting anything else prevents audience construction from arbitrary
    -- client-controlled host strings.
    IF v_issuer IS NULL
       OR v_issuer !~ '^https://[a-z0-9-]+[.]supabase[.]co/auth/v1$' THEN
      RAISE EXCEPTION
        'Citiviser MCP access-token hook received an invalid Supabase issuer';
    END IF;

    v_resource_uri := regexp_replace(
      v_issuer,
      '/auth/v1$',
      '/functions/v1/mcp'
    );

    v_claims := jsonb_set(
      v_claims,
      '{aud}',
      to_jsonb(v_resource_uri),
      true
    );
  END IF;

  -- Preserve every original claim (iss, sub, role, aal, amr, session_id,
  -- client_id, expiry, etc.); only aud changes for the exact enabled client.
  RETURN jsonb_build_object('claims', v_claims);
END;
$function$;

REVOKE ALL ON FUNCTION public.citiviser_mcp_access_token_hook(jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.citiviser_mcp_access_token_hook(jsonb)
  TO supabase_auth_admin;

DO $verify$
DECLARE
  v_function pg_proc%ROWTYPE;
  v_definition text;
BEGIN
  SELECT p.* INTO v_function
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public'
     AND p.proname = 'citiviser_mcp_access_token_hook'
     AND pg_get_function_identity_arguments(p.oid) = 'event jsonb';

  v_definition := pg_get_functiondef(
    'public.citiviser_mcp_access_token_hook(jsonb)'::regprocedure
  );

  IF NOT FOUND
     OR v_function.prosecdef IS TRUE
     OR NOT coalesce(v_function.proconfig @> ARRAY['search_path=""'], false)
     OR position('v_issuer := v_claims ->> ''iss''' IN v_definition) = 0
     OR position('/functions/v1/mcp' IN v_definition) = 0
     OR has_function_privilege(
       'anon',
       'public.citiviser_mcp_access_token_hook(jsonb)',
       'EXECUTE'
     )
     OR has_function_privilege(
       'authenticated',
       'public.citiviser_mcp_access_token_hook(jsonb)',
       'EXECUTE'
     )
     OR has_function_privilege(
       'service_role',
       'public.citiviser_mcp_access_token_hook(jsonb)',
       'EXECUTE'
     )
     OR NOT has_function_privilege(
       'supabase_auth_admin',
       'public.citiviser_mcp_access_token_hook(jsonb)',
       'EXECUTE'
     ) THEN
    RAISE EXCEPTION
      '0018 project-bound MCP Custom Access Token Hook verification failed';
  END IF;
END
$verify$;
