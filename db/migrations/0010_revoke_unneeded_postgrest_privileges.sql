-- 0010_revoke_unneeded_postgrest_privileges.sql
--
-- Citiviser's browser Supabase client is Auth-only. All business data is
-- served by authenticated Next.js routes/actions using the server Postgres
-- connection, or by the MCP Edge Function after verifying the OAuth user.
--
-- Supabase OAuth access tokens are ordinary authenticated-role access tokens
-- (plus client_id). They are NOT limited to the MCP tools. RLS party policies
-- on bookings/leads therefore expose every granted column through PostgREST.
-- Remove the Data API as a direct business-data surface; the MCP server must
-- use its server-only client and fixed, caller-filtered projections.
--
-- Supabase-managed supabase_admin default ACLs are platform-owned. After this
-- migration, also disable "Automatically expose new tables" in the project's
-- Data API settings and verify that setting in the release checklist.
--
-- This migration does not change grants in auth/storage schemas, does not
-- alter service_role grants, and does not revoke the application DB owner's
-- access. It intentionally preserves schema USAGE so Auth and API discovery
-- continue to work; without object privileges, public business objects are
-- not reachable through PostgREST/GraphQL.

-- RLS is an independent deny layer. Enable it on every existing public table
-- and install one restrictive policy for both browser roles. A restrictive
-- false policy remains effective if another migration later re-adds a
-- permissive policy or a table grant.
DO $enable_public_rls$
DECLARE
  relation record;
BEGIN
  FOR relation IN
    SELECT n.nspname, c.relname
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relkind IN ('r', 'p')
     ORDER BY c.relname
  LOOP
    EXECUTE format(
      'ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY',
      relation.nspname,
      relation.relname
    );

    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON %I.%I',
      'citiviser_deny_direct_data_api',
      relation.nspname,
      relation.relname
    );
    EXECUTE format(
      'CREATE POLICY %I ON %I.%I AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)',
      'citiviser_deny_direct_data_api',
      relation.nspname,
      relation.relname
    );
  END LOOP;
END
$enable_public_rls$;

-- Column ACLs are separate from table ACLs. Revoke every explicit column
-- privilege first, including grants on tables/views that were added after
-- migration 0007. This is essential: a residual column SELECT would remain a
-- direct PostgREST path even after the table-level ACL is removed.
DO $revoke_column_acl$
DECLARE
  relation record;
  column_list text;
BEGIN
  FOR relation IN
    SELECT c.oid::regclass AS relation_oid
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
     ORDER BY c.relname
  LOOP
    SELECT string_agg(format('%I', a.attname), ', ' ORDER BY a.attnum)
      INTO column_list
      FROM pg_attribute a
     WHERE a.attrelid = relation.relation_oid
       AND a.attnum > 0
       AND NOT a.attisdropped;

    IF column_list IS NOT NULL THEN
      EXECUTE format(
        'REVOKE ALL (%s) ON TABLE %s FROM PUBLIC, anon, authenticated',
        column_list,
        relation.relation_oid
      );
    END IF;

    -- Do not depend on ALL TABLES IN SCHEMA including every table-like
    -- relation class: explicitly revoke object ACLs from views/materialized
    -- views/foreign tables as well as the ordinary and partitioned tables.
    EXECUTE format(
      'REVOKE ALL PRIVILEGES ON TABLE %s FROM PUBLIC, anon, authenticated',
      relation.relation_oid
    );
  END LOOP;
END
$revoke_column_acl$;

-- Revoke object access separately from row filtering. Include PUBLIC because
-- both browser roles can inherit PUBLIC privileges.
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public
  FROM PUBLIC, anon, authenticated;

REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public
  FROM PUBLIC, anon, authenticated;

REVOKE ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public
  FROM PUBLIC, anon, authenticated;

-- Existing objects are now inaccessible to browser roles. Make objects
-- created by the postgres migration role opt-in rather than automatically
-- granting Data API access again.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON FUNCTIONS FROM anon, authenticated;

-- PostgreSQL grants EXECUTE on new functions to PUBLIC by default globally.
-- Revoke that default for objects created by the postgres migration role.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- Fail the migration instead of leaving an apparently hardened but still
-- directly reachable Data API surface.
DO $verify$
DECLARE
  client_role text;
  relation_oid oid;
  relation_name text;
  privilege_name text;
  sequence_oid oid;
  function_oid oid;
BEGIN
  FOREACH client_role IN ARRAY ARRAY['anon', 'authenticated']
  LOOP
    FOR relation_oid, relation_name IN
      SELECT c.oid, format('%I.%I', n.nspname, c.relname)
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public'
         AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
       ORDER BY c.relname
    LOOP
      -- MAINTAIN is PostgreSQL 17+ only; has_table_privilege() raises on an
      -- unknown privilege name, so gate it by server version to keep this
      -- migration replayable on PG15/16 while still verifying PG17.
      FOREACH privilege_name IN ARRAY ARRAY[
        'SELECT', 'INSERT', 'UPDATE', 'DELETE',
        'TRUNCATE', 'REFERENCES', 'TRIGGER'
      ] || CASE
             WHEN current_setting('server_version_num')::int >= 170000
             THEN ARRAY['MAINTAIN']::text[]
             ELSE ARRAY[]::text[]
           END
      LOOP
        IF has_table_privilege(client_role, relation_oid, privilege_name) THEN
          RAISE EXCEPTION 'Direct Data API table grant remains: role %, privilege %, relation %',
            client_role, privilege_name, relation_name;
        END IF;
      END LOOP;

      FOREACH privilege_name IN ARRAY ARRAY[
        'SELECT', 'INSERT', 'UPDATE', 'REFERENCES'
      ]
      LOOP
        IF has_any_column_privilege(client_role, relation_oid, privilege_name) THEN
          RAISE EXCEPTION 'Direct Data API column grant remains: role %, privilege %, relation %',
            client_role, privilege_name, relation_name;
        END IF;
      END LOOP;
    END LOOP;

    FOR sequence_oid IN
      SELECT c.oid
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public'
         AND c.relkind = 'S'
    LOOP
      FOREACH privilege_name IN ARRAY ARRAY['USAGE', 'SELECT', 'UPDATE']
      LOOP
        IF has_sequence_privilege(client_role, sequence_oid, privilege_name) THEN
          RAISE EXCEPTION 'Direct Data API sequence grant remains: role %, privilege %, sequence %',
            client_role, privilege_name, sequence_oid::regclass;
        END IF;
      END LOOP;
    END LOOP;

    FOR function_oid IN
      SELECT p.oid
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public'
    LOOP
      IF has_function_privilege(client_role, function_oid, 'EXECUTE') THEN
        RAISE EXCEPTION 'Direct Data API function EXECUTE grant remains: role %, function %',
          client_role, function_oid::regprocedure;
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
    RAISE EXCEPTION 'An existing public table still has row-level security disabled';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relkind IN ('r', 'p')
       AND NOT EXISTS (
         SELECT 1
           FROM pg_policies p
          WHERE p.schemaname = n.nspname
            AND p.tablename = c.relname
            AND p.policyname = 'citiviser_deny_direct_data_api'
            AND p.permissive = 'RESTRICTIVE'
            AND p.cmd = 'ALL'
            AND p.roles @> ARRAY['anon', 'authenticated']::name[]
       )
  ) THEN
    RAISE EXCEPTION 'A public table is missing the restrictive direct Data API deny policy';
  END IF;

  -- The trusted backend role must retain its established access path.
  IF NOT has_table_privilege('service_role', 'public.users', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.venues', 'UPDATE')
     OR NOT has_table_privilege('service_role', 'public.bookings', 'INSERT')
     OR NOT has_table_privilege('service_role', 'public.leads', 'INSERT')
     OR NOT has_table_privilege('service_role', 'public.utr_ledger', 'INSERT')
  THEN
    RAISE EXCEPTION 'Trusted service_role privileges were unexpectedly revoked';
  END IF;

  -- postgres-owned future public objects must not inherit client privileges.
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
       AND d.defaclnamespace = 0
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
    RAISE EXCEPTION 'Broad postgres default privileges remain for anon/authenticated or PUBLIC';
  END IF;

  -- Preserve trusted service_role defaults for future postgres-owned objects.
  IF NOT EXISTS (
    SELECT 1
      FROM pg_default_acl d
      CROSS JOIN LATERAL aclexplode(d.defaclacl) a
     WHERE d.defaclrole = 'postgres'::regrole
       AND d.defaclnamespace = 'public'::regnamespace
       AND a.grantee = 'service_role'::regrole
       AND d.defaclobjtype = 'r'
  ) OR NOT EXISTS (
    SELECT 1
      FROM pg_default_acl d
      CROSS JOIN LATERAL aclexplode(d.defaclacl) a
     WHERE d.defaclrole = 'postgres'::regrole
       AND d.defaclnamespace = 'public'::regnamespace
       AND a.grantee = 'service_role'::regrole
       AND d.defaclobjtype = 'S'
  ) OR NOT EXISTS (
    SELECT 1
      FROM pg_default_acl d
      CROSS JOIN LATERAL aclexplode(d.defaclacl) a
     WHERE d.defaclrole = 'postgres'::regrole
       AND d.defaclnamespace = 'public'::regnamespace
       AND a.grantee = 'service_role'::regrole
       AND d.defaclobjtype = 'f'
  ) THEN
    RAISE EXCEPTION 'Trusted service_role default privileges were unexpectedly removed';
  END IF;
END
$verify$;
