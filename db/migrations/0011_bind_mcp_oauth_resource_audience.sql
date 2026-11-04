-- 0011_bind_mcp_oauth_resource_audience.sql
--
-- Bind the Citiviser MCP resource audience to an explicitly approved
-- Supabase OAuth client and that client's active user consent.
--
-- The hook runs for all Auth token issuance. A mere client_id claim is NOT
-- authorization. This migration creates a closed-by-default operator-managed
-- client allowlist. An operator must inspect the registered OAuth client's
-- identity and exact redirect URI set, then snapshot the exact redirect_uris
-- value before enabling one client for this resource. A later redirect URI
-- change invalidates the approval until the operator re-approves the client. No client is pre-approved by this migration.
--
-- Initial OAuth code exchange additionally requires an approved, unexpired
-- authorization row for this exact resource. Refresh issuance re-checks the
-- durable allowlist and the user's active OAuth consent. The allowlist binds
-- the approved client to this one resource because oauth_consents stores
-- user/client/scopes but does not persist the resource indicator.
--
-- If Supabase changes the Auth internal OAuth schema/semantics, fail closed
-- and revalidate this hook against the actual deployed Auth version.

CREATE TABLE IF NOT EXISTS public.citiviser_mcp_oauth_client_allowlist (
  client_id uuid PRIMARY KEY
    REFERENCES auth.oauth_clients(id) ON DELETE CASCADE,
  resource_uri text NOT NULL DEFAULT
    'https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp'
    CHECK (resource_uri =
      'https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp'),
  approved_redirect_uris text NOT NULL
    CHECK (pg_catalog.length(pg_catalog.btrim(approved_redirect_uris)) > 0),
  enabled boolean NOT NULL DEFAULT false,
  approved_at timestamptz,
  approved_by text,
  approval_note text,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT citiviser_mcp_oauth_allowlist_approval_contract CHECK (
    NOT enabled OR (
      approved_at IS NOT NULL
      AND approved_by IS NOT NULL
      AND COALESCE(pg_catalog.length(pg_catalog.btrim(approval_note)), 0) > 0
      AND revoked_at IS NULL
    )
  )
);

ALTER TABLE public.citiviser_mcp_oauth_client_allowlist
  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.citiviser_mcp_oauth_client_allowlist
  FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS citiviser_mcp_oauth_allowlist_auth_read
  ON public.citiviser_mcp_oauth_client_allowlist;
CREATE POLICY citiviser_mcp_oauth_allowlist_auth_read
  ON public.citiviser_mcp_oauth_client_allowlist
  FOR SELECT TO supabase_auth_admin
  USING (enabled IS TRUE AND revoked_at IS NULL);

DROP POLICY IF EXISTS citiviser_mcp_oauth_allowlist_browser_deny
  ON public.citiviser_mcp_oauth_client_allowlist;
CREATE POLICY citiviser_mcp_oauth_allowlist_browser_deny
  ON public.citiviser_mcp_oauth_client_allowlist
  AS RESTRICTIVE
  FOR ALL TO anon, authenticated
  USING (false)
  WITH CHECK (false);

-- Do not inherit service_role's global/default access to this control-plane
-- table. Auth receives SELECT only; provisioning/revocation is an operator
-- action executed by the trusted database owner after out-of-band review.
REVOKE ALL ON TABLE public.citiviser_mcp_oauth_client_allowlist
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.citiviser_mcp_oauth_client_allowlist
  TO supabase_auth_admin;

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
  client_id_text text;
  client_uuid uuid;
  user_id_text text;
  user_uuid uuid;
  auth_method text;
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

  auth_method := COALESCE(event ->> 'authentication_method', '');
  IF auth_method NOT IN ('oauth', 'token_refresh') THEN
    RETURN pg_catalog.jsonb_build_object('claims', token_claims);
  END IF;

  -- Supabase client IDs and user IDs are UUIDs in its Auth OAuth catalog.
  -- Malformed/missing identifiers fail closed without modifying the token.
  client_id_text := NULLIF(pg_catalog.btrim(token_claims ->> 'client_id'), '');
  user_id_text := NULLIF(pg_catalog.btrim(event ->> 'user_id'), '');
  IF client_id_text IS NULL OR user_id_text IS NULL
     OR client_id_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR user_id_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  THEN
    RETURN pg_catalog.jsonb_build_object('claims', token_claims);
  END IF;

  client_uuid := client_id_text::uuid;
  user_uuid := user_id_text::uuid;

  -- A non-empty client_id is not trusted. The client must be explicitly
  -- enabled for this exact protected resource and must still exist.
  IF NOT EXISTS (
    SELECT 1
      FROM public.citiviser_mcp_oauth_client_allowlist AS allowed_client
      JOIN auth.oauth_clients AS registered_client
        ON registered_client.id = allowed_client.client_id
     WHERE allowed_client.client_id = client_uuid
       AND allowed_client.resource_uri = mcp_resource
       AND allowed_client.enabled IS TRUE
       AND allowed_client.revoked_at IS NULL
       AND registered_client.deleted_at IS NULL
       AND allowed_client.approved_redirect_uris = registered_client.redirect_uris
  ) THEN
    RETURN pg_catalog.jsonb_build_object('claims', token_claims);
  END IF;

  -- Consent must belong to this exact user and client, remain active, and
  -- include the required identity + refresh scopes. This is checked on every
  -- issuance, including refresh, so revoking the OAuth grant prevents new
  -- MCP-audience access tokens.
  IF NOT EXISTS (
    SELECT 1
      FROM auth.oauth_consents AS consent
     WHERE consent.user_id = user_uuid
       AND consent.client_id = client_uuid
       AND consent.revoked_at IS NULL
       AND pg_catalog.regexp_split_to_array(
         pg_catalog.btrim(COALESCE(consent.scopes, '')),
         '[[:space:]]+'
       ) @> ARRAY['openid', 'offline_access']::text[]
  ) THEN
    RETURN pg_catalog.jsonb_build_object('claims', token_claims);
  END IF;

  -- On initial authorization-code token issuance, require proof that this
  -- user approved the exact resource URI and that the authorization request
  -- has not expired. Supabase's authorization rows are short-lived.
  IF auth_method = 'oauth' AND NOT EXISTS (
    SELECT 1
      FROM auth.oauth_authorizations AS authorization
     WHERE authorization.user_id = user_uuid
       AND authorization.client_id = client_uuid
       AND authorization.resource = mcp_resource
       AND authorization.status::text = 'approved'
       AND authorization.expires_at > pg_catalog.now()
  ) THEN
    RETURN pg_catalog.jsonb_build_object('claims', token_claims);
  END IF;

  -- Refresh has no durable resource value in oauth_consents. The explicitly
  -- approved client allowlist binds this client to the one MCP resource;
  -- the user's non-revoked consent is re-checked above on every refresh.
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

-- Supabase Auth executes the hook as this role. Browser/service roles cannot
-- inspect the allowlist or invoke the hook through PostgREST.
REVOKE ALL ON FUNCTION public.citiviser_custom_access_token_hook(jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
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
  ) OR has_function_privilege(
    'service_role',
    'public.citiviser_custom_access_token_hook(jsonb)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'Browser and service roles must not execute the Citiviser token hook';
  END IF;

  IF has_table_privilege(
    'anon',
    'public.citiviser_mcp_oauth_client_allowlist',
    'SELECT'
  ) OR has_table_privilege(
    'authenticated',
    'public.citiviser_mcp_oauth_client_allowlist',
    'SELECT'
  ) OR has_table_privilege(
    'service_role',
    'public.citiviser_mcp_oauth_client_allowlist',
    'SELECT'
  ) THEN
    RAISE EXCEPTION 'Browser/service roles must not read the MCP OAuth client allowlist';
  END IF;

  IF NOT has_table_privilege(
    'supabase_auth_admin',
    'public.citiviser_mcp_oauth_client_allowlist',
    'SELECT'
  ) THEN
    RAISE EXCEPTION 'supabase_auth_admin cannot read the MCP OAuth client allowlist';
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
