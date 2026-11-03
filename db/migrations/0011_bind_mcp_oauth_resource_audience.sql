-- 0011_bind_mcp_oauth_resource_audience.sql
--
-- ChatGPT's MCP OAuth flow requires the access token audience to contain the
-- exact protected resource URI. The current Supabase OAuth server emits
-- aud="authenticated" and (until native RFC 8707 support is available) does
-- not bind its resource request to the issued token.
--
-- Supabase Custom Access Token Hooks are an officially supported mechanism
-- for customizing OAuth token claims. This hook appends Citiviser's single
-- MCP resource URI only when the protected Supabase OAuth client_id claim is
-- present. Normal browser/Supabase sessions without client_id are unchanged.
--
-- This is a single-resource workaround, not a general RFC 8707 authorization
-- server. Replace with native resource-indicator support when the upstream
-- Supabase Auth implementation is released and verified. Do not reuse this
-- Supabase OAuth server for unrelated resource servers without revisiting the
-- hook and client/resource allowlisting.

CREATE OR REPLACE FUNCTION public.citiviser_custom_access_token_hook(event jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $function$
DECLARE
  token_claims jsonb;
  original_audience jsonb;
  updated_audience jsonb;
  client_id text;
  mcp_resource constant text :=
    'https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp';
BEGIN
  IF pg_catalog.jsonb_typeof(event) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Citiviser access-token hook requires an event object';
  END IF;

  token_claims := event -> 'claims';
  IF pg_catalog.jsonb_typeof(token_claims) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Citiviser access-token hook requires an object-valued claims field';
  END IF;

  -- Only Supabase's own OAuth Server flow may receive the MCP audience.
  -- Do not add it to Google/social provider tokens, browser sessions, or other
  -- authentication methods even if similarly named metadata is present.
  IF COALESCE(event ->> 'authentication_method', '') NOT IN ('oauth', 'token_refresh') THEN
    RETURN pg_catalog.jsonb_build_object('claims', token_claims);
  END IF;

  -- Supabase Auth inserts client_id into trusted top-level access-token
  -- claims for OAuth Server tokens. Never use user_metadata or input fields.
  client_id := NULLIF(pg_catalog.btrim(token_claims ->> 'client_id'), '');
  IF client_id IS NULL THEN
    RETURN pg_catalog.jsonb_build_object('claims', token_claims);
  END IF;

  original_audience := token_claims -> 'aud';
  IF pg_catalog.jsonb_typeof(original_audience) = 'string' THEN
    updated_audience := pg_catalog.jsonb_build_array(
      original_audience #>> '{}',
      mcp_resource
    );
  ELSIF pg_catalog.jsonb_typeof(original_audience) = 'array' THEN
    IF NOT EXISTS (
      SELECT 1
        FROM pg_catalog.jsonb_array_elements_text(original_audience) AS audience_item(value)
       WHERE audience_item.value = mcp_resource
    ) THEN
      updated_audience := original_audience || pg_catalog.jsonb_build_array(mcp_resource);
    ELSE
      updated_audience := original_audience;
    END IF;
  ELSE
    RAISE EXCEPTION 'Citiviser access-token hook requires a string or array audience claim';
  END IF;

  token_claims := pg_catalog.jsonb_set(
    token_claims,
    '{aud}',
    updated_audience,
    true
  );

  RETURN pg_catalog.jsonb_build_object('claims', token_claims);
END;
$function$;

-- Supabase Auth executes configured Custom Access Token Hooks as this role.
-- Keep invocation private: do not expose the hook as an RPC to browser roles.
REVOKE ALL ON FUNCTION public.citiviser_custom_access_token_hook(jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.citiviser_custom_access_token_hook(jsonb)
  TO supabase_auth_admin;

DO $verify$
BEGIN
  IF NOT has_function_privilege(
    'supabase_auth_admin',
    'public.citiviser_custom_access_token_hook(jsonb)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'supabase_auth_admin cannot execute the Citiviser token hook';
  END IF;

  IF has_function_privilege(
    'anon',
    'public.citiviser_custom_access_token_hook(jsonb)',
    'EXECUTE'
  ) OR has_function_privilege(
    'authenticated',
    'public.citiviser_custom_access_token_hook(jsonb)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'Browser roles must not execute the Citiviser token hook';
  END IF;

  IF (
    SELECT prosecdef
      FROM pg_proc
     WHERE oid = 'public.citiviser_custom_access_token_hook(jsonb)'::regprocedure
  ) THEN
    RAISE EXCEPTION 'Citiviser token hook must remain SECURITY INVOKER';
  END IF;
END
$verify$;
