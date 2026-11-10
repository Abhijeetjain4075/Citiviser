-- Verify current objects and future postgres-owned objects after migration 0010.
DO $verify$
DECLARE
  role_name text;
  relation_oid oid;
  relation_name text;
  privilege_name text;
  sequence_oid oid;
  function_oid oid;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated']
  LOOP
    FOR relation_oid, relation_name IN
      SELECT c.oid, format('%I.%I', n.nspname, c.relname)
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public'
         AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
       ORDER BY c.relname
    LOOP
      FOREACH privilege_name IN ARRAY ARRAY[
        'SELECT', 'INSERT', 'UPDATE', 'DELETE',
        'TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN'
      ]
      LOOP
        IF has_table_privilege(role_name, relation_oid, privilege_name) THEN
          RAISE EXCEPTION 'Browser-role privilege remains: role %, privilege %, relation %',
            role_name, privilege_name, relation_name;
        END IF;
      END LOOP;

      FOREACH privilege_name IN ARRAY ARRAY[
        'SELECT', 'INSERT', 'UPDATE', 'REFERENCES'
      ]
      LOOP
        IF has_any_column_privilege(role_name, relation_oid, privilege_name) THEN
          RAISE EXCEPTION 'Browser-role column privilege remains: role %, privilege %, relation %',
            role_name, privilege_name, relation_name;
        END IF;
      END LOOP;
    END LOOP;

    FOR sequence_oid IN
      SELECT c.oid
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind = 'S'
    LOOP
      FOREACH privilege_name IN ARRAY ARRAY['USAGE', 'SELECT', 'UPDATE']
      LOOP
        IF has_sequence_privilege(role_name, sequence_oid, privilege_name) THEN
          RAISE EXCEPTION 'Browser-role sequence privilege remains: role %, sequence %',
            role_name, sequence_oid::regclass;
        END IF;
      END LOOP;
    END LOOP;

    FOR function_oid IN
      SELECT p.oid
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public'
    LOOP
      IF has_function_privilege(role_name, function_oid, 'EXECUTE') THEN
        RAISE EXCEPTION 'Browser-role function EXECUTE remains: role %, function %',
          role_name, function_oid::regprocedure;
      END IF;
    END LOOP;
  END LOOP;

  IF EXISTS (
    SELECT 1
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relkind IN ('r', 'p')
       AND NOT c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'A public base/partitioned table is missing RLS';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relkind IN ('r', 'p')
       AND NOT EXISTS (
         SELECT 1 FROM pg_policies p
          WHERE p.schemaname = n.nspname
            AND p.tablename = c.relname
            AND p.policyname = 'citiviser_deny_direct_data_api'
            AND p.permissive = 'RESTRICTIVE'
            AND p.cmd = 'ALL'
            AND p.roles @> ARRAY['anon', 'authenticated']::name[]
       )
  ) THEN
    RAISE EXCEPTION 'A public base/partitioned table is missing the restrictive deny policy';
  END IF;

  -- Existing restrictive deny policy must override the permissive probe policy.
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public'
       AND tablename = 'oauth_data_api_probe'
       AND policyname = 'citiviser_deny_direct_data_api'
       AND permissive = 'RESTRICTIVE'
       AND cmd = 'ALL'
  ) THEN
    RAISE EXCEPTION 'The OAuth probe table is missing its restrictive deny policy';
  END IF;

  IF NOT has_table_privilege('service_role', 'public.users', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.venues', 'UPDATE')
     OR NOT has_table_privilege('service_role', 'public.bookings', 'INSERT')
     OR NOT has_table_privilege('service_role', 'public.leads', 'INSERT')
     OR NOT has_table_privilege('service_role', 'public.utr_ledger', 'INSERT')
  THEN
    RAISE EXCEPTION 'service_role lost an established server-side table privilege';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM pg_default_acl d
      CROSS JOIN LATERAL aclexplode(d.defaclacl) a
     WHERE d.defaclrole = 'postgres'::regrole
       AND d.defaclnamespace = 'public'::regnamespace
       AND a.grantee IN ('anon'::regrole, 'authenticated'::regrole)
       AND d.defaclobjtype IN ('r', 'S', 'f')
  ) OR EXISTS (
    SELECT 1
      FROM pg_default_acl d
      CROSS JOIN LATERAL aclexplode(d.defaclacl) a
     WHERE d.defaclrole = 'postgres'::regrole
       AND d.defaclobjtype = 'f'
       AND a.grantee = 0
  ) THEN
    RAISE EXCEPTION 'postgres default ACL still grants access to anon/authenticated/PUBLIC';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_default_acl d
    CROSS JOIN LATERAL aclexplode(d.defaclacl) a
     WHERE d.defaclrole = 'postgres'::regrole
       AND d.defaclnamespace = 'public'::regnamespace
       AND a.grantee = 'service_role'::regrole
       AND d.defaclobjtype = 'r'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_default_acl d
    CROSS JOIN LATERAL aclexplode(d.defaclacl) a
     WHERE d.defaclrole = 'postgres'::regrole
       AND d.defaclnamespace = 'public'::regnamespace
       AND a.grantee = 'service_role'::regrole
       AND d.defaclobjtype = 'S'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_default_acl d
    CROSS JOIN LATERAL aclexplode(d.defaclacl) a
     WHERE d.defaclrole = 'postgres'::regrole
       AND d.defaclnamespace = 'public'::regnamespace
       AND a.grantee = 'service_role'::regrole
       AND d.defaclobjtype = 'f'
  ) THEN
    RAISE EXCEPTION 'postgres default privileges for service_role were not preserved';
  END IF;
END
$verify$;

-- GraphQL's public entry point remains executable, but SECURITY INVOKER must
-- not inherit table access after migration 0010 revokes the authenticated role.
DO $graphql_grant$
BEGIN
  IF NOT has_function_privilege(
    'authenticated',
    'graphql_public.oauth_data_api_probe()',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'GraphQL invoker fixture is not executable by authenticated';
  END IF;

  IF (
    SELECT prosecdef
      FROM pg_proc
     WHERE oid = 'graphql_public.oauth_data_api_probe()'::regprocedure
  ) THEN
    RAISE EXCEPTION 'GraphQL probe must remain SECURITY INVOKER';
  END IF;
END
$graphql_grant$;

SET ROLE authenticated;
DO $graphql_access$
BEGIN
  BEGIN
    PERFORM graphql_public.oauth_data_api_probe();
    RAISE EXCEPTION 'GraphQL invoker unexpectedly read public business data';
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;
END
$graphql_access$;
RESET ROLE;

-- Test future postgres-owned objects: the new object defaults must not
-- recreate browser-role access after the migration.
CREATE TABLE public.oauth_data_api_future_table (
  id text PRIMARY KEY,
  private_value text
);
CREATE SEQUENCE public.oauth_data_api_future_sequence;
CREATE FUNCTION public.oauth_data_api_future_function()
RETURNS text
LANGUAGE sql
AS $function$
  SELECT 'future-private';
$function$;

DO $future_verify$
BEGIN
  IF has_table_privilege('anon', 'public.oauth_data_api_future_table', 'SELECT')
     OR has_table_privilege('authenticated', 'public.oauth_data_api_future_table', 'SELECT')
     OR has_any_column_privilege('anon', 'public.oauth_data_api_future_table', 'SELECT')
     OR has_any_column_privilege('authenticated', 'public.oauth_data_api_future_table', 'SELECT')
  THEN
    RAISE EXCEPTION 'A future table inherited direct browser-role access';
  END IF;

  IF has_sequence_privilege('anon', 'public.oauth_data_api_future_sequence', 'USAGE')
     OR has_sequence_privilege('authenticated', 'public.oauth_data_api_future_sequence', 'USAGE')
  THEN
    RAISE EXCEPTION 'A future sequence inherited direct browser-role access';
  END IF;

  IF has_function_privilege('anon', 'public.oauth_data_api_future_function()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.oauth_data_api_future_function()', 'EXECUTE')
  THEN
    RAISE EXCEPTION 'A future function inherited direct browser-role access';
  END IF;

  IF NOT has_table_privilege('service_role', 'public.oauth_data_api_future_table', 'SELECT')
     OR NOT has_sequence_privilege('service_role', 'public.oauth_data_api_future_sequence', 'USAGE')
     OR NOT has_function_privilege('service_role', 'public.oauth_data_api_future_function()', 'EXECUTE')
  THEN
    RAISE EXCEPTION 'A future trusted service_role grant was not preserved';
  END IF;
END
$future_verify$;
