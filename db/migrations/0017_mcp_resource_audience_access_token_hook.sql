-- 0017_mcp_resource_audience_access_token_hook.sql
-- Bind only explicitly allowlisted MCP OAuth clients to the Citiviser MCP
-- resource audience. All unrelated website sessions and OAuth clients retain
-- Supabase's original audience. The hook is inert until an owner enables it in
-- Authentication > Hooks and adds the reviewed client id to this table.

CREATE TABLE public.citiviser_mcp_oauth_resource_clients (
  client_id text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT citiviser_mcp_oauth_resource_client_id_valid CHECK (
    char_length(client_id) BETWEEN 1 AND 2048
    AND client_id = btrim(client_id)
    AND client_id !~ '[[:cntrl:]]'
  )
);

COMMENT ON TABLE public.citiviser_mcp_oauth_resource_clients IS
  'Owner-managed allowlist for resource-bound MCP OAuth access tokens. Only enabled client IDs receive the exact Citiviser MCP aud claim from the Custom Access Token Hook.';
COMMENT ON COLUMN public.citiviser_mcp_oauth_resource_clients.client_id IS
  'Exact Supabase OAuth client_id registered for the Citiviser ChatGPT MCP connection.';
COMMENT ON COLUMN public.citiviser_mcp_oauth_resource_clients.enabled IS
  'Only enabled client IDs receive the MCP resource audience; no rows are enabled by default.';

ALTER TABLE public.citiviser_mcp_oauth_resource_clients ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.citiviser_mcp_oauth_resource_clients
  FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA public TO supabase_auth_admin;
GRANT SELECT ON TABLE public.citiviser_mcp_oauth_resource_clients
  TO supabase_auth_admin;

CREATE POLICY citiviser_mcp_auth_hook_reads_enabled_clients
  ON public.citiviser_mcp_oauth_resource_clients
  FOR SELECT
  TO supabase_auth_admin
  USING (enabled IS TRUE);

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
  v_allowlisted boolean := false;
BEGIN
  v_claims := event -> 'claims';

  IF jsonb_typeof(v_claims) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Citiviser MCP access-token hook received invalid claims';
  END IF;

  -- Supabase OAuth access tokens carry client_id. Refresh-token issuance keeps
  -- that client_id, so this exact allowlist works for initial and refreshed
  -- access tokens without depending on the authentication_method string.
  -- Rewrite the audience only for OAuth issuance or refresh. A password,
  -- OTP, anonymous, or other authentication method must retain its original
  -- audience even if a client_id claim is unexpectedly present.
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
    v_claims := jsonb_set(
      v_claims,
      '{aud}',
      to_jsonb('https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp'::text),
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
BEGIN
  SELECT p.* INTO v_function
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public'
     AND p.proname = 'citiviser_mcp_access_token_hook'
     AND pg_get_function_identity_arguments(p.oid) = 'event jsonb';

  IF NOT FOUND
     OR v_function.prosecdef IS TRUE
     OR NOT coalesce(v_function.proconfig @> ARRAY['search_path=""'], false)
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
    RAISE EXCEPTION '0017 Custom Access Token Hook function or grants failed verification';
  END IF;

  IF has_table_privilege(
       'anon',
       'public.citiviser_mcp_oauth_resource_clients',
       'SELECT'
     )
     OR has_table_privilege(
       'authenticated',
       'public.citiviser_mcp_oauth_resource_clients',
       'SELECT'
     )
     OR has_table_privilege(
       'service_role',
       'public.citiviser_mcp_oauth_resource_clients',
       'SELECT'
     )
     OR NOT has_table_privilege(
       'supabase_auth_admin',
       'public.citiviser_mcp_oauth_resource_clients',
       'SELECT'
     ) THEN
    RAISE EXCEPTION '0017 MCP OAuth client allowlist table grants failed verification';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.citiviser_mcp_oauth_resource_clients
  ) THEN
    RAISE EXCEPTION '0017 MCP OAuth resource-client allowlist must start empty';
  END IF;
END
$verify$;
