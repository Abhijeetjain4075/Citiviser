-- Verify exact-resource, approved-client and active-user-consent token behavior.
INSERT INTO auth.oauth_clients (id, deleted_at)
VALUES
  ('10000000-0000-4000-8000-000000000001', NULL),
  ('10000000-0000-4000-8000-000000000002', NULL)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.citiviser_mcp_oauth_client_allowlist (
  client_id, resource_uri, approved_redirect_uris, enabled, approved_at, approved_by, approval_note
)
VALUES (
  '10000000-0000-4000-8000-000000000001',
  'https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp',
  '["https://chatgpt.com/connector/callback"]',
  true, pg_catalog.now(), 'migration-test', 'Disposable CI ChatGPT client fixture'
)
ON CONFLICT (client_id) DO UPDATE
SET enabled = true, approved_at = pg_catalog.now(), approved_by = 'migration-test',
    approved_redirect_uris = '["https://chatgpt.com/connector/callback"]',
    approval_note = 'Disposable CI ChatGPT client fixture', revoked_at = NULL;

INSERT INTO auth.oauth_consents (client_id, user_id, scopes, revoked_at)
VALUES
  ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','openid email profile offline_access',NULL),
  ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002','openid offline_access',NULL),
  ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000003','openid offline_access',NULL),
  ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000004','openid offline_access',NULL),
  ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000005','openid offline_access',NULL),
  ('10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001','openid offline_access',NULL),
  ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000006','openid offline_access',NULL)
ON CONFLICT DO NOTHING;

INSERT INTO auth.oauth_authorizations (client_id,user_id,resource,status,expires_at)
VALUES
  ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp','approved',pg_catalog.now()+interval '2 minutes'),
  ('10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001','https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp','approved',pg_catalog.now()+interval '2 minutes'),
  ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002','https://wrong-resource.example/mcp','approved',pg_catalog.now()+interval '2 minutes'),
  ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000003','https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp','pending',pg_catalog.now()+interval '2 minutes'),
  ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000004','https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp','approved',pg_catalog.now()-interval '1 minute'),
  ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000005','https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp','denied',pg_catalog.now()+interval '2 minutes'),
  ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000006',NULL,'approved',pg_catalog.now()+interval '2 minutes')
ON CONFLICT DO NOTHING;

DO $verify$
DECLARE
  resource_uri constant text :=
    'https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp';
  client_id constant text := '10000000-0000-4000-8000-000000000001';
  user_id constant text := '20000000-0000-4000-8000-000000000001';
  result jsonb;
  claims jsonb;
  expected_aud jsonb := pg_catalog.jsonb_build_array('authenticated', resource_uri);
BEGIN
  -- Approved exact-resource authorization + explicit client allowlist +
  -- active user consent succeeds.
  result := public.citiviser_custom_access_token_hook(pg_catalog.jsonb_build_object(
    'authentication_method','oauth','user_id',user_id,
    'claims',pg_catalog.jsonb_build_object(
      'sub',user_id,'role','authenticated','aud','authenticated','client_id',client_id
    )
  ));
  IF result #> '{claims,aud}' <> expected_aud THEN
    RAISE EXCEPTION 'Approved OAuth client/user/resource did not receive MCP audience: %',result;
  END IF;

  -- A registered redirect URI set that differs from the operator-reviewed
  -- snapshot invalidates the client's approval.
  UPDATE auth.oauth_clients
     SET redirect_uris = '["https://attacker.example/callback"]'
   WHERE id = '10000000-0000-4000-8000-000000000001';
  result := public.citiviser_custom_access_token_hook(pg_catalog.jsonb_build_object(
    'authentication_method','oauth','user_id',user_id,
    'claims',pg_catalog.jsonb_build_object(
      'sub',user_id,'role','authenticated','aud','authenticated','client_id',client_id
    )
  ));
  IF result #> '{claims,aud}' <> '"authenticated"'::jsonb THEN
    RAISE EXCEPTION 'Changed OAuth redirect URI retained MCP approval';
  END IF;
  UPDATE auth.oauth_clients
     SET redirect_uris = '["https://chatgpt.com/connector/callback"]'
   WHERE id = '10000000-0000-4000-8000-000000000001';

  -- A client with consent and a valid resource authorization is still denied
  -- until an operator explicitly enables it in the MCP client allowlist.
  result := public.citiviser_custom_access_token_hook(pg_catalog.jsonb_build_object(
    'authentication_method','oauth','user_id',user_id,
    'claims',pg_catalog.jsonb_build_object(
      'sub',user_id,'role','authenticated','aud','authenticated',
      'client_id','10000000-0000-4000-8000-000000000002'
    )
  ));
  IF result #> '{claims,aud}' <> '"authenticated"'::jsonb THEN
    RAISE EXCEPTION 'Unapproved OAuth client gained MCP audience';
  END IF;

  -- Wrong resource, pending, expired, denied and missing-resource authorizations
  -- all fail closed; each user still has an otherwise active consent.
  result := public.citiviser_custom_access_token_hook(pg_catalog.jsonb_build_object(
    'authentication_method','oauth','user_id','20000000-0000-4000-8000-000000000002',
    'claims',pg_catalog.jsonb_build_object('aud','authenticated','client_id',client_id)
  ));
  IF result #> '{claims,aud}' <> '"authenticated"'::jsonb THEN RAISE EXCEPTION 'Wrong resource accepted'; END IF;

  result := public.citiviser_custom_access_token_hook(pg_catalog.jsonb_build_object(
    'authentication_method','oauth','user_id','20000000-0000-4000-8000-000000000003',
    'claims',pg_catalog.jsonb_build_object('aud','authenticated','client_id',client_id)
  ));
  IF result #> '{claims,aud}' <> '"authenticated"'::jsonb THEN RAISE EXCEPTION 'Pending authorization accepted'; END IF;

  result := public.citiviser_custom_access_token_hook(pg_catalog.jsonb_build_object(
    'authentication_method','oauth','user_id','20000000-0000-4000-8000-000000000004',
    'claims',pg_catalog.jsonb_build_object('aud','authenticated','client_id',client_id)
  ));
  IF result #> '{claims,aud}' <> '"authenticated"'::jsonb THEN RAISE EXCEPTION 'Expired authorization accepted'; END IF;

  result := public.citiviser_custom_access_token_hook(pg_catalog.jsonb_build_object(
    'authentication_method','oauth','user_id','20000000-0000-4000-8000-000000000005',
    'claims',pg_catalog.jsonb_build_object('aud','authenticated','client_id',client_id)
  ));
  IF result #> '{claims,aud}' <> '"authenticated"'::jsonb THEN RAISE EXCEPTION 'Denied authorization accepted'; END IF;

  result := public.citiviser_custom_access_token_hook(pg_catalog.jsonb_build_object(
    'authentication_method','oauth','user_id','20000000-0000-4000-8000-000000000006',
    'claims',pg_catalog.jsonb_build_object('aud','authenticated','client_id',client_id)
  ));
  IF result #> '{claims,aud}' <> '"authenticated"'::jsonb THEN RAISE EXCEPTION 'Missing resource accepted'; END IF;

  -- Wrong user must not borrow another user's active consent/authorization.
  result := public.citiviser_custom_access_token_hook(pg_catalog.jsonb_build_object(
    'authentication_method','oauth','user_id','20000000-0000-4000-8000-000000000007',
    'claims',pg_catalog.jsonb_build_object('aud','authenticated','client_id',client_id)
  ));
  IF result #> '{claims,aud}' <> '"authenticated"'::jsonb THEN RAISE EXCEPTION 'Different user borrowed consent'; END IF;

  -- A malformed or missing user/client ID fails closed.
  result := public.citiviser_custom_access_token_hook(pg_catalog.jsonb_build_object(
    'authentication_method','oauth','user_id',user_id,
    'claims',pg_catalog.jsonb_build_object('aud','authenticated','client_id','not-a-uuid')
  ));
  IF result #> '{claims,aud}' <> '"authenticated"'::jsonb THEN RAISE EXCEPTION 'Malformed client ID accepted'; END IF;

  result := public.citiviser_custom_access_token_hook(pg_catalog.jsonb_build_object(
    'authentication_method','oauth',
    'claims',pg_catalog.jsonb_build_object('aud','authenticated','client_id',client_id)
  ));
  IF result #> '{claims,aud}' <> '"authenticated"'::jsonb THEN RAISE EXCEPTION 'Missing user ID accepted'; END IF;

  -- Refresh succeeds only while the explicit client approval and user's
  -- durable consent are active.
  result := public.citiviser_custom_access_token_hook(pg_catalog.jsonb_build_object(
    'authentication_method','token_refresh','user_id',user_id,
    'claims',pg_catalog.jsonb_build_object('aud','authenticated','client_id',client_id)
  ));
  IF result #> '{claims,aud}' <> expected_aud THEN RAISE EXCEPTION 'Valid refresh was denied'; END IF;

  UPDATE auth.oauth_consents AS consent
     SET revoked_at = pg_catalog.now()
   WHERE consent.user_id = '20000000-0000-4000-8000-000000000001'::uuid
     AND consent.client_id = '10000000-0000-4000-8000-000000000001'::uuid;
  result := public.citiviser_custom_access_token_hook(pg_catalog.jsonb_build_object(
    'authentication_method','token_refresh','user_id','20000000-0000-4000-8000-000000000001',
    'claims',pg_catalog.jsonb_build_object('aud','authenticated','client_id',client_id)
  ));
  IF result #> '{claims,aud}' <> '"authenticated"'::jsonb THEN RAISE EXCEPTION 'Revoked user consent still receives MCP audience'; END IF;

  -- Non-OAuth browser sessions and external OAuth provider sessions are unchanged.
  result := public.citiviser_custom_access_token_hook('{"authentication_method":"password","claims":{"aud":"authenticated","role":"authenticated"}}'::jsonb);
  IF result #> '{claims,aud}' <> '"authenticated"'::jsonb THEN RAISE EXCEPTION 'Password session changed'; END IF;

  result := public.citiviser_custom_access_token_hook(pg_catalog.jsonb_build_object(
    'authentication_method','oauth_provider/authorization_code','user_id',user_id,
    'claims',pg_catalog.jsonb_build_object('aud','authenticated','client_id',client_id)
  ));
  IF result #> '{claims,aud}' <> '"authenticated"'::jsonb THEN RAISE EXCEPTION 'External OAuth provider gained MCP audience'; END IF;

  -- Existing array audience is preserved without duplicates.
  INSERT INTO auth.oauth_consents (client_id,user_id,scopes,revoked_at)
  VALUES (client_id::uuid,'20000000-0000-4000-8000-000000000001','openid offline_access',NULL);
  UPDATE auth.oauth_authorizations AS authorization SET expires_at = pg_catalog.now()+interval '2 minutes'
   WHERE authorization.user_id='20000000-0000-4000-8000-000000000001'::uuid
     AND authorization.client_id='10000000-0000-4000-8000-000000000001'::uuid
     AND authorization.resource='https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp';
  result := public.citiviser_custom_access_token_hook(pg_catalog.jsonb_build_object(
    'authentication_method','oauth','user_id',user_id,
    'claims',pg_catalog.jsonb_build_object(
      'aud',expected_aud,'client_id',client_id
    )
  ));
  IF result #> '{claims,aud}' <> expected_aud THEN RAISE EXCEPTION 'Audience duplicated'; END IF;
END
$verify$;

-- Supabase Auth's hook role can read only enabled allowlist entries and can
-- execute the function. It cannot write to the table or use it as a data API.
DO $privileges$
BEGIN
  IF NOT has_function_privilege('supabase_auth_admin','public.citiviser_custom_access_token_hook(jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'supabase_auth_admin cannot execute hook';
  END IF;
  IF has_table_privilege('anon','public.citiviser_mcp_oauth_client_allowlist','SELECT')
     OR has_table_privilege('authenticated','public.citiviser_mcp_oauth_client_allowlist','SELECT')
     OR has_table_privilege('service_role','public.citiviser_mcp_oauth_client_allowlist','SELECT') THEN
    RAISE EXCEPTION 'Browser or service role can read allowlist';
  END IF;
  IF has_table_privilege('supabase_auth_admin','public.citiviser_mcp_oauth_client_allowlist','INSERT')
     OR has_table_privilege('supabase_auth_admin','public.citiviser_mcp_oauth_client_allowlist','UPDATE')
     OR has_table_privilege('supabase_auth_admin','public.citiviser_mcp_oauth_client_allowlist','DELETE') THEN
    RAISE EXCEPTION 'Supabase Auth can mutate allowlist';
  END IF;
END
$privileges$;

SET ROLE supabase_auth_admin;
SELECT public.citiviser_custom_access_token_hook(pg_catalog.jsonb_build_object(
  'authentication_method','token_refresh',
  'user_id','20000000-0000-4000-8000-000000000001',
  'claims',pg_catalog.jsonb_build_object(
    'aud','authenticated','client_id','10000000-0000-4000-8000-000000000001'
  )
));
RESET ROLE;
