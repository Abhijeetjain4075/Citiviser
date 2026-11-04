-- Verify self-service, exact-resource client binding and user-consent checks.
INSERT INTO auth.oauth_clients (
  id, redirect_uris, client_type, token_endpoint_auth_method, deleted_at
)
VALUES
  ('10000000-0000-4000-8000-000000000001','["https://chatgpt.com/connector/callback"]','public','none',NULL),
  ('10000000-0000-4000-8000-000000000002','["https://chatgpt.com/connector/callback"]','public','none',NULL),
  ('10000000-0000-4000-8000-000000000003','["https://chatgpt.com/connector/callback"]','confidential','client_secret_basic',NULL)
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.oauth_consents (client_id,user_id,scopes,revoked_at)
VALUES
  ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','openid email profile offline_access',NULL),
  ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002','openid email profile offline_access',NULL),
  ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000003','openid email profile offline_access',NULL),
  ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000004','openid email profile offline_access',NULL),
  ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000005','openid email profile offline_access',NULL),
  ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000006','openid email profile offline_access',NULL),
  ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000007','openid email profile offline_access',NULL),
  ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000008','openid email profile offline_access',NULL),
  ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000009','openid email profile offline_access',NULL),
  ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000010','openid email profile offline_access',NULL),
  ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000011','openid offline_access',NULL),
  ('10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001','openid email profile offline_access',NULL),
  ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000012','openid email profile offline_access',NULL),
  ('10000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000001','openid email profile offline_access',NULL)
ON CONFLICT DO NOTHING;

INSERT INTO auth.oauth_authorizations (
  id, client_id, user_id, resource, redirect_uri, scope,
  code_challenge_method, response_type, status, expires_at, approved_at
)
VALUES
  ('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
   'https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp','https://chatgpt.com/connector/callback','openid email profile offline_access',
   's256','code','approved',pg_catalog.now()+interval '2 minutes',pg_catalog.now()),
  ('30000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001',
   'https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp','https://chatgpt.com/connector/callback','openid email profile offline_access',
   's256','code','approved',pg_catalog.now()+interval '2 minutes',pg_catalog.now()),
  ('30000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002',
   'https://wrong-resource.example/mcp','https://chatgpt.com/connector/callback','openid email profile offline_access',
   's256','code','approved',pg_catalog.now()+interval '2 minutes',pg_catalog.now()),
  ('30000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000003',
   'https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp','https://chatgpt.com/connector/callback','openid email profile offline_access',
   's256','code','pending',pg_catalog.now()+interval '2 minutes',NULL),
  ('30000000-0000-4000-8000-000000000005','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000004',
   'https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp','https://chatgpt.com/connector/callback','openid email profile offline_access',
   's256','code','approved',pg_catalog.now()-interval '1 minute',pg_catalog.now()-interval '2 minutes'),
  ('30000000-0000-4000-8000-000000000006','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000005',
   'https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp','https://chatgpt.com/connector/callback','openid email profile offline_access',
   's256','code','denied',pg_catalog.now()+interval '2 minutes',NULL),
  ('30000000-0000-4000-8000-000000000007','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000006',
   NULL,'https://chatgpt.com/connector/callback','openid email profile offline_access',
   's256','code','approved',pg_catalog.now()+interval '2 minutes',pg_catalog.now()),
  ('30000000-0000-4000-8000-000000000008','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000008',
   'https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp','https://attacker.example/callback','openid email profile offline_access',
   's256','code','approved',pg_catalog.now()+interval '2 minutes',pg_catalog.now()),
  ('30000000-0000-4000-8000-000000000009','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000009',
   'https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp','https://chatgpt.com/connector/callback','openid email profile offline_access',
   'plain','code','approved',pg_catalog.now()+interval '2 minutes',pg_catalog.now()),
  ('30000000-0000-4000-8000-000000000010','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000010',
   'https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp','https://chatgpt.com/connector/callback','openid admin:all offline_access',
   's256','code','approved',pg_catalog.now()+interval '2 minutes',pg_catalog.now()),
  ('30000000-0000-4000-8000-000000000011','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000011',
   'https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp','https://chatgpt.com/connector/callback','openid email profile offline_access',
   's256','code','approved',pg_catalog.now()+interval '2 minutes',pg_catalog.now()),
  ('30000000-0000-4000-8000-000000000012','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000012',
   'https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp','https://chatgpt.com/connector/callback','openid email profile offline_access',
   's256','code','approved',pg_catalog.now()+interval '2 minutes',pg_catalog.now()),
  ('30000000-0000-4000-8000-000000000013','10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001',
   'https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp','https://chatgpt.com/connector/callback','openid email profile offline_access',
   's256','code','approved',pg_catalog.now()+interval '2 minutes',pg_catalog.now()),
  ('30000000-0000-4000-8000-000000000014','10000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000001',
   'https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp','https://chatgpt.com/connector/callback','openid email profile offline_access',
   's256','code','approved',pg_catalog.now()+interval '2 minutes',pg_catalog.now())
ON CONFLICT DO NOTHING;

DO $verify$
DECLARE
  client_one constant text := '10000000-0000-4000-8000-000000000001';
  client_two constant text := '10000000-0000-4000-8000-000000000002';
  confidential_client constant text := '10000000-0000-4000-8000-000000000003';
  user_one constant text := '20000000-0000-4000-8000-000000000001';
  mcp_resource_uri constant text :=
    'https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp';
  expected_aud jsonb := pg_catalog.jsonb_build_array('authenticated', mcp_resource_uri);
  result jsonb;
  invalid_user_id text;
  binding_count integer;
BEGIN
  -- First DCR client automatically binds after explicit user approval.
  result := public.citiviser_custom_access_token_hook(pg_catalog.jsonb_build_object(
    'authentication_method','oauth','user_id',user_one,
    'claims',pg_catalog.jsonb_build_object('sub',user_one,'role','authenticated','aud','authenticated','client_id',client_one)
  ));
  IF result #> '{claims,aud}' <> expected_aud THEN
    RAISE EXCEPTION 'Approved OAuth authorization did not receive MCP audience: %', result;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.citiviser_mcp_oauth_resource_bindings
    WHERE client_id = client_one::uuid
      AND resource_uri = mcp_resource_uri
      AND redirect_uris_snapshot = '["https://chatgpt.com/connector/callback"]'
      AND revoked_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Initial authorization did not create a durable MCP resource binding';
  END IF;

  -- A second DCR client is also self-service; there is no operator allowlist.
  result := public.citiviser_custom_access_token_hook(pg_catalog.jsonb_build_object(
    'authentication_method','oauth','user_id',user_one,
    'claims',pg_catalog.jsonb_build_object('sub',user_one,'role','authenticated','aud','authenticated','client_id',client_two)
  ));
  IF result #> '{claims,aud}' <> expected_aud THEN
    RAISE EXCEPTION 'Second approved DCR client required operator provisioning';
  END IF;

  -- The same client may serve another user only after that user's own
  -- active consent and exact-resource authorization.
  result := public.citiviser_custom_access_token_hook(pg_catalog.jsonb_build_object(
    'authentication_method','oauth','user_id','20000000-0000-4000-8000-000000000012',
    'claims',pg_catalog.jsonb_build_object('aud','authenticated','client_id',client_one)
  ));
  IF result #> '{claims,aud}' <> expected_aud THEN
    RAISE EXCEPTION 'Second user with own consent could not use shared client';
  END IF;

  -- Wrong resource/status/expiry/callback, plain PKCE, unsupported scope,
  -- or missing consent must never bind a client or add the MCP audience.
  FOR invalid_user_id IN
    SELECT test.user_id FROM (VALUES
      ('20000000-0000-4000-8000-000000000002'),
      ('20000000-0000-4000-8000-000000000003'),
      ('20000000-0000-4000-8000-000000000004'),
      ('20000000-0000-4000-8000-000000000005'),
      ('20000000-0000-4000-8000-000000000006'),
      ('20000000-0000-4000-8000-000000000008'),
      ('20000000-0000-4000-8000-000000000009'),
      ('20000000-0000-4000-8000-000000000010'),
      ('20000000-0000-4000-8000-000000000011')
    ) AS test(user_id)
  LOOP
    result := public.citiviser_custom_access_token_hook(pg_catalog.jsonb_build_object(
      'authentication_method','oauth','user_id',invalid_user_id,
      'claims',pg_catalog.jsonb_build_object('aud','authenticated','client_id',client_one)
    ));
    IF result #> '{claims,aud}' <> '"authenticated"'::jsonb THEN
      RAISE EXCEPTION 'Invalid OAuth authorization obtained MCP audience for user %: %',
        invalid_user_id, result;
    END IF;
  END LOOP;

  -- A confidential client is not eligible for the ChatGPT public-client path.
  result := public.citiviser_custom_access_token_hook(pg_catalog.jsonb_build_object(
    'authentication_method','oauth','user_id',user_one,
    'claims',pg_catalog.jsonb_build_object('aud','authenticated','client_id',confidential_client)
  ));
  IF result #> '{claims,aud}' <> '"authenticated"'::jsonb THEN
    RAISE EXCEPTION 'Confidential OAuth client gained MCP audience';
  END IF;

  -- Deleted client cannot refresh; redirect URI changes also invalidate the
  -- persistent binding. A new client registration is required.
  UPDATE auth.oauth_clients SET deleted_at = pg_catalog.now()
   WHERE id = client_two::uuid;
  result := public.citiviser_custom_access_token_hook(pg_catalog.jsonb_build_object(
    'authentication_method','token_refresh','user_id',user_one,
    'claims',pg_catalog.jsonb_build_object('aud','authenticated','client_id',client_two)
  ));
  IF result #> '{claims,aud}' <> '"authenticated"'::jsonb THEN
    RAISE EXCEPTION 'Deleted OAuth client retained MCP audience on refresh';
  END IF;
  UPDATE auth.oauth_clients SET deleted_at = NULL WHERE id = client_two::uuid;

  UPDATE auth.oauth_clients
     SET redirect_uris = '["https://attacker.example/callback"]'
   WHERE id = client_one::uuid;
  result := public.citiviser_custom_access_token_hook(pg_catalog.jsonb_build_object(
    'authentication_method','token_refresh','user_id',user_one,
    'claims',pg_catalog.jsonb_build_object('aud','authenticated','client_id',client_one)
  ));
  IF result #> '{claims,aud}' <> '"authenticated"'::jsonb THEN
    RAISE EXCEPTION 'Changed OAuth redirect URI retained MCP audience';
  END IF;
  UPDATE auth.oauth_clients
     SET redirect_uris = '["https://chatgpt.com/connector/callback"]'
   WHERE id = client_one::uuid;

  -- Active consent plus unchanged registration allows refresh.
  result := public.citiviser_custom_access_token_hook(pg_catalog.jsonb_build_object(
    'authentication_method','token_refresh','user_id',user_one,
    'claims',pg_catalog.jsonb_build_object('aud','authenticated','client_id',client_one)
  ));
  IF result #> '{claims,aud}' <> expected_aud THEN
    RAISE EXCEPTION 'Valid refresh was denied';
  END IF;

  -- Revoked consent blocks future refresh tokens.
  UPDATE auth.oauth_consents AS consent
     SET revoked_at = pg_catalog.now()
   WHERE consent.user_id = user_one::uuid
     AND consent.client_id = client_one::uuid;
  result := public.citiviser_custom_access_token_hook(pg_catalog.jsonb_build_object(
    'authentication_method','token_refresh','user_id',user_one,
    'claims',pg_catalog.jsonb_build_object('aud','authenticated','client_id',client_one)
  ));
  IF result #> '{claims,aud}' <> '"authenticated"'::jsonb THEN
    RAISE EXCEPTION 'Revoked user consent still receives MCP audience';
  END IF;

  -- Non-OAuth browser sessions and external OAuth provider sessions stay unchanged.
  result := public.citiviser_custom_access_token_hook(
    '{"authentication_method":"password","claims":{"aud":"authenticated","role":"authenticated"}}'::jsonb
  );
  IF result #> '{claims,aud}' <> '"authenticated"'::jsonb THEN
    RAISE EXCEPTION 'Password session changed';
  END IF;
  result := public.citiviser_custom_access_token_hook(pg_catalog.jsonb_build_object(
    'authentication_method','oauth_provider/authorization_code','user_id',user_one,
    'claims',pg_catalog.jsonb_build_object('aud','authenticated','client_id',client_one)
  ));
  IF result #> '{claims,aud}' <> '"authenticated"'::jsonb THEN
    RAISE EXCEPTION 'External OAuth provider gained MCP audience';
  END IF;

  -- A fresh non-revoked consent row permits refresh. An existing array aud
  -- is preserved without adding the same resource twice.
  INSERT INTO auth.oauth_consents (client_id,user_id,scopes,revoked_at)
  VALUES (client_one::uuid,user_one::uuid,'openid email profile offline_access',NULL);
  result := public.citiviser_custom_access_token_hook(pg_catalog.jsonb_build_object(
    'authentication_method','token_refresh','user_id',user_one,
    'claims',pg_catalog.jsonb_build_object('aud',expected_aud,'client_id',client_one)
  ));
  IF result #> '{claims,aud}' <> expected_aud THEN
    RAISE EXCEPTION 'MCP audience duplicated';
  END IF;

  SELECT pg_catalog.count(*) INTO binding_count
  FROM public.citiviser_mcp_oauth_resource_bindings;
  IF binding_count <> 2 THEN
    RAISE EXCEPTION 'Expected two self-service resource bindings, found %', binding_count;
  END IF;
END
$verify$;

-- Call under the actual Supabase Auth role, not just the postgres owner.
SET ROLE supabase_auth_admin;
SELECT public.citiviser_custom_access_token_hook(pg_catalog.jsonb_build_object(
  'authentication_method','token_refresh',
  'user_id','20000000-0000-4000-8000-000000000001',
  'claims',pg_catalog.jsonb_build_object(
    'aud','authenticated','client_id','10000000-0000-4000-8000-000000000001'
  )
));
RESET ROLE;

DO $privileges$
BEGIN
  IF NOT has_function_privilege('supabase_auth_admin','public.citiviser_custom_access_token_hook(jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'supabase_auth_admin cannot execute hook';
  END IF;
  IF has_function_privilege('anon','public.citiviser_custom_access_token_hook(jsonb)','EXECUTE')
     OR has_function_privilege('authenticated','public.citiviser_custom_access_token_hook(jsonb)','EXECUTE')
     OR has_function_privilege('service_role','public.citiviser_custom_access_token_hook(jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'Browser/service roles can execute token hook';
  END IF;
  IF has_table_privilege('anon','public.citiviser_mcp_oauth_resource_bindings','SELECT')
     OR has_table_privilege('authenticated','public.citiviser_mcp_oauth_resource_bindings','SELECT')
     OR has_table_privilege('service_role','public.citiviser_mcp_oauth_resource_bindings','SELECT') THEN
    RAISE EXCEPTION 'Browser/service roles can read resource bindings';
  END IF;
  IF NOT has_table_privilege('supabase_auth_admin','public.citiviser_mcp_oauth_resource_bindings','SELECT')
     OR NOT has_table_privilege('supabase_auth_admin','public.citiviser_mcp_oauth_resource_bindings','INSERT')
     OR NOT has_table_privilege('supabase_auth_admin','public.citiviser_mcp_oauth_resource_bindings','UPDATE') THEN
    RAISE EXCEPTION 'supabase_auth_admin cannot manage resource bindings';
  END IF;
  IF has_table_privilege('supabase_auth_admin','public.citiviser_mcp_oauth_resource_bindings','DELETE') THEN
    RAISE EXCEPTION 'supabase_auth_admin must not delete resource bindings';
  END IF;
  IF (SELECT prosecdef FROM pg_proc
       WHERE oid='public.citiviser_custom_access_token_hook(jsonb)'::regprocedure) THEN
    RAISE EXCEPTION 'Token hook must remain SECURITY INVOKER';
  END IF;
END
$privileges$;
