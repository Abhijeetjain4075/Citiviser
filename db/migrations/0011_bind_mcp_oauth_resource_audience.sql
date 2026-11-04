-- 0011_bind_mcp_oauth_resource_audience.sql
--
-- Bind a DCR-registered OAuth client to the Citiviser MCP resource only
-- after Supabase has recorded a valid, explicit user-approved authorization.
-- The Auth token hook learns this binding automatically: no operator must
-- manually approve each user/client registration.
--
-- Initial code exchange requires an approved, unexpired authorization for
-- this exact resource, an exact registered redirect URI, response_type=code,
-- S256 PKCE, and a supported scope set contained in active user consent.
-- A client_id is permanently bound to one resource and one redirect-URI set.
-- Every refresh re-checks that binding, the current client and the user's
-- active non-revoked consent. Revoked consent prevents future MCP-audience
-- tokens; existing JWT access tokens remain valid until their normal expiry.
--
-- The hook is VOLATILE because it creates one durable resource-binding row
-- inside Supabase Auth's token-issuance transaction. It remains SECURITY
-- INVOKER and can write only to this private table as supabase_auth_admin.
-- It never writes to Supabase's auth schema.
--
-- If Supabase changes its internal Auth OAuth schema/semantics, fail closed
-- and revalidate this hook against the actual deployed Auth version.

CREATE TABLE IF NOT EXISTS public.citiviser_mcp_oauth_resource_bindings (
  client_id uuid PRIMARY KEY
    REFERENCES auth.oauth_clients(id) ON DELETE CASCADE,
  resource_uri text NOT NULL DEFAULT
    'https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp'
    CHECK (resource_uri =
      'https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp'),
  redirect_uris_snapshot text NOT NULL
    CHECK (pg_catalog.length(pg_catalog.btrim(redirect_uris_snapshot)) > 0),
  latest_authorization_id uuid NOT NULL,
  first_authorized_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  last_authorized_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

ALTER TABLE public.citiviser_mcp_oauth_resource_bindings
  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.citiviser_mcp_oauth_resource_bindings
  FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS citiviser_mcp_oauth_binding_auth_access
  ON public.citiviser_mcp_oauth_resource_bindings;
CREATE POLICY citiviser_mcp_oauth_binding_auth_access
  ON public.citiviser_mcp_oauth_resource_bindings
  FOR ALL TO supabase_auth_admin
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS citiviser_mcp_oauth_binding_browser_deny
  ON public.citiviser_mcp_oauth_resource_bindings;
CREATE POLICY citiviser_mcp_oauth_binding_browser_deny
  ON public.citiviser_mcp_oauth_resource_bindings
  AS RESTRICTIVE
  FOR ALL TO anon, authenticated, service_role
  USING (false)
  WITH CHECK (false);

REVOKE ALL ON TABLE public.citiviser_mcp_oauth_resource_bindings
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE
  ON TABLE public.citiviser_mcp_oauth_resource_bindings
  TO supabase_auth_admin;
GRANT USAGE ON SCHEMA public TO supabase_auth_admin;

CREATE OR REPLACE FUNCTION public.citiviser_custom_access_token_hook(event jsonb)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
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
  registered_redirect_uris text;
  consent_scope_text text;
  consent_scopes text[];
  requested_scopes text[];
  authorization_record record;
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

  -- Supabase OAuth client and user IDs are UUIDs. Malformed/missing values
  -- fail closed without changing the ordinary authenticated audience.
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

  -- Only active public clients using the public-client token method are
  -- eligible. Supabase stores redirect_uris as JSON text.
  SELECT registered_client.redirect_uris
    INTO registered_redirect_uris
    FROM auth.oauth_clients AS registered_client
   WHERE registered_client.id = client_uuid
     AND registered_client.deleted_at IS NULL
     AND registered_client.client_type::text = 'public'
     AND registered_client.token_endpoint_auth_method = 'none'
     AND CASE
       WHEN pg_catalog.jsonb_typeof(registered_client.redirect_uris::jsonb) = 'array'
       THEN true
       ELSE false
     END;

  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('claims', token_claims);
  END IF;

  -- The user must have active consent for this exact OAuth client. The
  -- consent is re-read for every issuance, including refresh.
  SELECT consent.scopes
    INTO consent_scope_text
    FROM auth.oauth_consents AS consent
   WHERE consent.user_id = user_uuid
     AND consent.client_id = client_uuid
     AND consent.revoked_at IS NULL
   ORDER BY consent.granted_at DESC
   LIMIT 1;

  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('claims', token_claims);
  END IF;

  consent_scopes := pg_catalog.regexp_split_to_array(
    pg_catalog.btrim(COALESCE(consent_scope_text, '')),
    '[[:space:]]+'
  );

  IF NOT (consent_scopes @> ARRAY['openid', 'offline_access']::text[]) THEN
    RETURN pg_catalog.jsonb_build_object('claims', token_claims);
  END IF;

  IF auth_method = 'oauth' THEN
    -- Initial authorization-code exchange: require a live approved record
    -- for the exact MCP resource, an exact registered callback, S256 PKCE,
    -- and only scopes already granted by this user's active consent.
    SELECT authz.id, authz.redirect_uri, authz.scope
      INTO authorization_record
      FROM auth.oauth_authorizations AS authz
     WHERE authz.user_id = user_uuid
       AND authz.client_id = client_uuid
       AND authz.resource = mcp_resource
       AND authz.status::text = 'approved'
       AND authz.approved_at IS NOT NULL
       AND authz.expires_at > pg_catalog.now()
       AND authz.response_type::text = 'code'
       AND authz.code_challenge_method::text = 's256'
       AND NULLIF(pg_catalog.btrim(authz.code_challenge), '') IS NOT NULL
       AND CASE
         WHEN pg_catalog.jsonb_typeof(registered_redirect_uris::jsonb) = 'array'
         THEN EXISTS (
           SELECT 1
             FROM pg_catalog.jsonb_array_elements_text(
               registered_redirect_uris::jsonb
             ) AS registered_uri(value)
            WHERE registered_uri.value = authz.redirect_uri
         )
         ELSE false
       END;

    IF NOT FOUND THEN
      RETURN pg_catalog.jsonb_build_object('claims', token_claims);
    END IF;

    requested_scopes := pg_catalog.regexp_split_to_array(
      pg_catalog.btrim(COALESCE(authorization_record.scope, '')),
      '[[:space:]]+'
    );

    IF NOT (
      requested_scopes @> ARRAY['openid', 'offline_access']::text[]
      AND requested_scopes <@ ARRAY[
        'openid', 'email', 'profile', 'phone', 'offline_access'
      ]::text[]
      AND requested_scopes <@ consent_scopes
    ) THEN
      RETURN pg_catalog.jsonb_build_object('claims', token_claims);
    END IF;

    -- First valid user authorization automatically binds this DCR client
    -- to one MCP resource and one immutable redirect-URI set. A second
    -- OAuth resource or changed callback cannot silently reuse this ID.
    INSERT INTO public.citiviser_mcp_oauth_resource_bindings (
      client_id,
      resource_uri,
      redirect_uris_snapshot,
      latest_authorization_id,
      first_authorized_at,
      last_authorized_at,
      created_at,
      updated_at
    )
    VALUES (
      client_uuid,
      mcp_resource,
      registered_redirect_uris,
      authorization_record.id,
      pg_catalog.now(),
      pg_catalog.now(),
      pg_catalog.now(),
      pg_catalog.now()
    )
    ON CONFLICT (client_id) DO UPDATE
       SET latest_authorization_id = EXCLUDED.latest_authorization_id,
           last_authorized_at = pg_catalog.now(),
           updated_at = pg_catalog.now()
     WHERE public.citiviser_mcp_oauth_resource_bindings.resource_uri =
             EXCLUDED.resource_uri
       AND public.citiviser_mcp_oauth_resource_bindings.redirect_uris_snapshot =
             EXCLUDED.redirect_uris_snapshot
       AND public.citiviser_mcp_oauth_resource_bindings.revoked_at IS NULL;
  END IF;

  -- Both initial authorization and refresh require an unchanged client
  -- registration and the persistent one-resource binding.
  IF NOT EXISTS (
    SELECT 1
      FROM public.citiviser_mcp_oauth_resource_bindings AS binding
     WHERE binding.client_id = client_uuid
       AND binding.resource_uri = mcp_resource
       AND binding.redirect_uris_snapshot = registered_redirect_uris
       AND binding.revoked_at IS NULL
  ) THEN
    RETURN pg_catalog.jsonb_build_object('claims', token_claims);
  END IF;

  -- Preserve the standard authenticated audience and append the MCP resource
  -- exactly once. The Edge Function independently requires this exact aud.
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

REVOKE ALL ON FUNCTION public.citiviser_custom_access_token_hook(jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.citiviser_custom_access_token_hook(jsonb)
  TO supabase_auth_admin;

DO $privileges$
BEGIN
  IF NOT has_function_privilege(
    'supabase_auth_admin',
    'public.citiviser_custom_access_token_hook(jsonb)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'supabase_auth_admin cannot execute Citiviser token hook';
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
    RAISE EXCEPTION 'Browser/service roles must not execute Citiviser token hook';
  END IF;

  IF has_table_privilege(
    'anon','public.citiviser_mcp_oauth_resource_bindings','SELECT'
  ) OR has_table_privilege(
    'authenticated','public.citiviser_mcp_oauth_resource_bindings','SELECT'
  ) OR has_table_privilege(
    'service_role','public.citiviser_mcp_oauth_resource_bindings','SELECT'
  ) THEN
    RAISE EXCEPTION 'Browser/service roles must not read MCP resource bindings';
  END IF;

  IF NOT has_table_privilege(
    'supabase_auth_admin',
    'public.citiviser_mcp_oauth_resource_bindings',
    'SELECT'
  ) OR NOT has_table_privilege(
    'supabase_auth_admin',
    'public.citiviser_mcp_oauth_resource_bindings',
    'INSERT'
  ) OR NOT has_table_privilege(
    'supabase_auth_admin',
    'public.citiviser_mcp_oauth_resource_bindings',
    'UPDATE'
  ) THEN
    RAISE EXCEPTION 'supabase_auth_admin cannot manage private MCP resource bindings';
  END IF;

  IF has_table_privilege(
    'supabase_auth_admin',
    'public.citiviser_mcp_oauth_resource_bindings',
    'DELETE'
  ) THEN
    RAISE EXCEPTION 'supabase_auth_admin must not delete MCP resource bindings';
  END IF;

  IF (
    SELECT prosecdef
      FROM pg_proc
     WHERE oid = 'public.citiviser_custom_access_token_hook(jsonb)'::regprocedure
  ) THEN
    RAISE EXCEPTION 'Citiviser token hook must remain SECURITY INVOKER';
  END IF;
END
$privileges$;
