-- Verify resource-bound OAuth audience behavior and private hook execution.
DO $verify$
DECLARE
  resource_uri constant text :=
    'https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp';
  result jsonb;
  claims jsonb;
  actual_aud jsonb;
BEGIN
  -- A standard Supabase OAuth token must retain authenticated as the first
  -- audience (used by the Supabase Data API) and add the MCP resource.
  result := public.citiviser_custom_access_token_hook(
    '{
      "authentication_method": "oauth",
      "claims": {
        "sub": "00000000-0000-4000-8000-000000000001",
        "role": "authenticated",
        "aud": "authenticated",
        "client_id": "chatgpt-client-fixture"
      }
    }'::jsonb
  );
  claims := result -> 'claims';
  actual_aud := claims -> 'aud';
  IF actual_aud <> pg_catalog.jsonb_build_array('authenticated', resource_uri) THEN
    RAISE EXCEPTION 'Expected [authenticated, MCP resource] audience, got %', actual_aud;
  END IF;
  IF claims ->> 'client_id' <> 'chatgpt-client-fixture' THEN
    RAISE EXCEPTION 'OAuth client_id claim was not preserved';
  END IF;
  IF claims ->> 'role' <> 'authenticated' THEN
    RAISE EXCEPTION 'Supabase role claim was not preserved';
  END IF;

  -- Normal browser/Supabase sessions have no OAuth client_id and must remain
  -- byte-for-byte equivalent at the claims-object level.
  result := public.citiviser_custom_access_token_hook(
    '{
      "authentication_method": "password",
      "claims": {
        "sub": "00000000-0000-4000-8000-000000000002",
        "role": "authenticated",
        "aud": "authenticated"
      }
    }'::jsonb
  );
  claims := result -> 'claims';
  IF claims -> 'aud' <> '"authenticated"'::jsonb THEN
    RAISE EXCEPTION 'Non-OAuth session audience must remain unchanged';
  END IF;
  IF claims ? 'client_id' THEN
    RAISE EXCEPTION 'Non-OAuth session unexpectedly gained a client_id';
  END IF;

  -- OAuth access-token refreshes must retain the resource audience.
  -- Supabase identifies issuance as token_refresh but preserves client_id.
  result := public.citiviser_custom_access_token_hook(
    '{
      "authentication_method": "token_refresh",
      "claims": {
        "sub": "00000000-0000-4000-8000-000000000005",
        "role": "authenticated",
        "aud": "authenticated",
        "client_id": "chatgpt-client-fixture"
      }
    }'::jsonb
  );
  claims := result -> 'claims';
  IF claims -> 'aud' <> pg_catalog.jsonb_build_array(
    'authenticated',
    resource_uri
  ) THEN
    RAISE EXCEPTION 'OAuth token refresh lost MCP resource audience: %', claims -> 'aud';
  END IF;

  -- A non-OAuth refresh with no client_id must remain unchanged.
  result := public.citiviser_custom_access_token_hook(
    '{
      "authentication_method": "token_refresh",
      "claims": {
        "sub": "00000000-0000-4000-8000-000000000006",
        "role": "authenticated",
        "aud": "authenticated"
      }
    }'::jsonb
  );
  claims := result -> 'claims';
  IF claims -> 'aud' <> '"authenticated"'::jsonb THEN
    RAISE EXCEPTION 'Regular token refresh must not gain MCP resource audience';
  END IF;

  -- Missing authentication_method is not evidence of an OAuth Server token.
  -- Even a client_id-shaped claim must not gain the MCP audience without it.
  result := public.citiviser_custom_access_token_hook(
    '{
      "claims": {
        "sub": "00000000-0000-4000-8000-000000000007",
        "role": "authenticated",
        "aud": "authenticated",
        "client_id": "unclassified-client-fixture"
      }
    }'::jsonb
  );
  claims := result -> 'claims';
  IF claims -> 'aud' <> '"authenticated"'::jsonb THEN
    RAISE EXCEPTION 'Missing authentication_method must not gain MCP audience';
  END IF;

  -- Social/OIDC provider sign-in is not Supabase's OAuth Server client flow.
  -- A similarly named metadata claim must not gain this MCP resource.
  result := public.citiviser_custom_access_token_hook(
    '{
      "authentication_method": "oauth_provider/authorization_code",
      "claims": {
        "sub": "00000000-0000-4000-8000-000000000004",
        "role": "authenticated",
        "aud": "authenticated",
        "client_id": "provider-metadata-not-server-oauth"
      }
    }'::jsonb
  );
  claims := result -> 'claims';
  IF claims -> 'aud' <> '"authenticated"'::jsonb THEN
    RAISE EXCEPTION 'Social OAuth provider session must not gain MCP audience';
  END IF;

  -- Native RFC 8707 support may already include the resource. The hook must
  -- not duplicate it when that upstream implementation is introduced.
  result := public.citiviser_custom_access_token_hook(
    pg_catalog.jsonb_build_object(
      'authentication_method', 'oauth',
      'claims', pg_catalog.jsonb_build_object(
        'sub', '00000000-0000-4000-8000-000000000003',
        'role', 'authenticated',
        'aud', pg_catalog.jsonb_build_array('authenticated', resource_uri),
        'client_id', 'future-native-resource-client'
      )
    )
  );
  actual_aud := result #> '{claims,aud}';
  IF actual_aud <> pg_catalog.jsonb_build_array('authenticated', resource_uri) THEN
    RAISE EXCEPTION 'Existing resource audience was not preserved without duplication: %', actual_aud;
  END IF;

  -- Missing/invalid audience with an OAuth client must fail closed.
  BEGIN
    PERFORM public.citiviser_custom_access_token_hook(
      '{
        "authentication_method": "oauth",
        "claims": {
          "role": "authenticated",
          "client_id": "invalid-token-fixture"
        }
      }'::jsonb
    );
    RAISE EXCEPTION 'Expected missing audience to be rejected';
  EXCEPTION
    WHEN raise_exception THEN
      IF SQLERRM = 'Expected missing audience to be rejected' THEN
        RAISE;
      END IF;
  END;
END
$verify$;

-- Supabase Auth invokes the hook as supabase_auth_admin; prove that exact role
-- can execute it and browser roles cannot.
DO $privileges$
BEGIN
  IF NOT has_function_privilege(
    'supabase_auth_admin',
    'public.citiviser_custom_access_token_hook(jsonb)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'supabase_auth_admin cannot execute hook';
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
    RAISE EXCEPTION 'Browser role can execute hook';
  END IF;

  IF (
    SELECT prosecdef
      FROM pg_proc
     WHERE oid = 'public.citiviser_custom_access_token_hook(jsonb)'::regprocedure
  ) THEN
    RAISE EXCEPTION 'Hook must not be SECURITY DEFINER';
  END IF;
END
$privileges$;

-- The Supabase Auth hook role can invoke the function; it cannot access
-- arbitrary public business tables because migration 0010 revoked its
-- client-role grants and the hook is purely claim-transforming.
SET ROLE supabase_auth_admin;
SELECT public.citiviser_custom_access_token_hook(
  '{"claims":{"aud":"authenticated","client_id":"auth-role-fixture"}}'::jsonb
);
RESET ROLE;
