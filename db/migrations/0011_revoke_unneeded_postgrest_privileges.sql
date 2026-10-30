-- 0011_revoke_unneeded_postgrest_privileges.sql
--
-- Citiviser uses a server-mediated data architecture. The browser Supabase
-- client is used for Auth only; business data is accessed through server
-- actions/API routes using the application PostgreSQL connection.
--
-- Therefore anon/authenticated must not have direct table, sequence, or
-- function privileges in public. RLS remains enabled as defense in depth,
-- but it is not relied upon as a substitute for GRANT/REVOKE controls.
--
-- Existing project defaults grant broad privileges to anon/authenticated.
-- Remove those grants for existing objects and for future objects created by
-- the postgres migration role. Supabase-managed supabase_admin default ACLs
-- are platform-owned and cannot be changed by a project migration; keep the
-- Data API "automatically expose new tables" setting disabled/reviewed too.

-- The production project has an ensure_rls DDL event trigger, but plain
-- PostgreSQL migration-contract environments do not necessarily have that
-- Supabase-managed trigger. Explicitly enable RLS on each existing public
-- table and add an independent restrictive deny policy for browser roles.
-- This migration intentionally makes all public-schema business data
-- server-mediated; browser clients use Supabase Auth only.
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

-- Remove both table-level and column-level grants (PostgreSQL REVOKE on a
-- table also removes corresponding column grants).
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public
  FROM PUBLIC, anon, authenticated;

REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public
  FROM PUBLIC, anon, authenticated;

REVOKE ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public
  FROM PUBLIC, anon, authenticated;

-- Future objects created by the postgres migration role must be opt-in.
-- Keep service_role's existing grants intact for trusted server-side use.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON FUNCTIONS FROM anon, authenticated;

-- New PostgreSQL functions grant EXECUTE to PUBLIC by default. Do not allow
-- future public routines to become browser-callable unless explicitly granted.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

DO $verify$
DECLARE
  client_role text;
  relation_oid oid;
  relation_name text;
  privilege_name text;
  sequence_oid oid;
  function_oid oid;
BEGIN
  FOREACH client_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    FOR relation_oid, relation_name IN
      SELECT c.oid, format('%I.%I', n.nspname, c.relname)
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public'
         AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
       ORDER BY c.relname
    LOOP
      FOREACH privilege_name IN ARRAY ARRAY[
        'SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE',
        'REFERENCES', 'TRIGGER', 'MAINTAIN'
      ] LOOP
        IF has_table_privilege(client_role, relation_oid, privilege_name) THEN
          RAISE EXCEPTION 'Direct Data API table grant remains: role %, privilege %, relation %',
            client_role, privilege_name, relation_name;
        END IF;
      END LOOP;

      FOREACH privilege_name IN ARRAY ARRAY[
        'SELECT', 'INSERT', 'UPDATE', 'REFERENCES'
      ] LOOP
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
      FOREACH privilege_name IN ARRAY ARRAY['USAGE', 'SELECT', 'UPDATE'] LOOP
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

  IF NOT has_table_privilege('service_role', 'public.users', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.venues', 'UPDATE')
     OR NOT has_table_privilege('service_role', 'public.bookings', 'INSERT')
     OR NOT has_table_privilege('service_role', 'public.leads', 'INSERT')
     OR NOT has_table_privilege('service_role', 'public.utr_ledger', 'INSERT') THEN
    RAISE EXCEPTION 'Trusted service_role privileges were unexpectedly revoked';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM pg_default_acl d
      CROSS JOIN LATERAL aclexplode(d.defaclacl) a
     WHERE d.defaclrole = 'postgres'::regrole
       AND d.defaclnamespace = 'public'::regnamespace
       AND (
         a.grantee IN ('anon'::regrole, 'authenticated'::regrole)
         OR (a.grantee = 0 AND d.defaclobjtype = 'f')
       )
       AND d.defaclobjtype IN ('r', 'S', 'f')
  ) THEN
    RAISE EXCEPTION 'Broad postgres default privileges remain for anon/authenticated in public';
  END IF;

  -- Preserve Supabase's trusted server-role defaults for future objects.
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
