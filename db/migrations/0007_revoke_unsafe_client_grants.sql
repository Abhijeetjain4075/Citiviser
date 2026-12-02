-- 0007_revoke_unsafe_client_grants.sql
--
-- Citiviser's browser client authenticates through Supabase Auth; application
-- data access is performed by the server using the PostgreSQL application
-- connection. Anonymous/authenticated PostgREST access to users/venues is not
-- required and exposes sensitive columns if rows become populated.
--
-- poka-yoke: removes both table-level and explicit column-level grants so a
-- broad SELECT/UPDATE grant cannot silently re-expose PII or role/KYC columns.

DO $revoke_client_grants$
DECLARE
  target_table regclass;
  column_list text;
BEGIN
  FOREACH target_table IN ARRAY ARRAY['public.users'::regclass, 'public.venues'::regclass]
  LOOP
    SELECT string_agg(format('%I', a.attname), ', ' ORDER BY a.attnum)
      INTO column_list
      FROM pg_attribute a
     WHERE a.attrelid = target_table
       AND a.attnum > 0
       AND NOT a.attisdropped;

    IF column_list IS NULL THEN
      RAISE EXCEPTION 'Expected table % to exist; refusing to apply client-grant hardening blindly', target_table;
    END IF;

    -- Column ACLs and table ACLs are distinct in PostgreSQL, so revoke both.
    EXECUTE format(
      'REVOKE ALL (%s) ON TABLE %s FROM PUBLIC, anon, authenticated',
      column_list,
      target_table
    );
    EXECUTE format(
      'REVOKE ALL PRIVILEGES ON TABLE %s FROM PUBLIC, anon, authenticated',
      target_table
    );
  END LOOP;
END
$revoke_client_grants$;

-- RLS is an independent control plane. These restrictive policies keep the
-- client roles blocked if a future migration accidentally re-adds a table grant
-- or introduces a new permissive policy. The server connection remains outside
-- these client roles; do not FORCE RLS on the table owner in this migration.
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.venues ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS users_deny_direct_data_api ON public.users;
CREATE POLICY users_deny_direct_data_api
  ON public.users AS RESTRICTIVE
  FOR ALL TO anon, authenticated
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS venues_deny_direct_data_api ON public.venues;
CREATE POLICY venues_deny_direct_data_api
  ON public.venues AS RESTRICTIVE
  FOR ALL TO anon, authenticated
  USING (false)
  WITH CHECK (false);

-- Fail the migration instead of leaving plausible-looking partial hardening.
DO $verify_client_grants$
DECLARE
  client_role text;
  target_table text;
  privilege_name text;
BEGIN
  FOREACH client_role IN ARRAY ARRAY['anon', 'authenticated']
  LOOP
    FOREACH target_table IN ARRAY ARRAY['public.users', 'public.venues']
    LOOP
      -- MAINTAIN only exists on PostgreSQL 17+. has_table_privilege() raises
      -- on an unknown privilege name, so the list is version-gated to keep this
      -- migration replayable on PG15/16 (Supabase's default) and still cover
      -- PG17 where the privilege is grantable.
      FOREACH privilege_name IN ARRAY ARRAY[
        'SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'
      ] || CASE
             WHEN current_setting('server_version_num')::int >= 170000
             THEN ARRAY['MAINTAIN']::text[]
             ELSE ARRAY[]::text[]
           END
      LOOP
        IF has_table_privilege(client_role, target_table, privilege_name) THEN
          RAISE EXCEPTION 'Unsafe direct client privilege remains: role %, privilege %, table %',
            client_role, privilege_name, target_table;
        END IF;
      END LOOP;
    END LOOP;

    IF NOT EXISTS (
         SELECT 1
           FROM pg_policies
          WHERE schemaname = 'public'
            AND tablename = 'users'
            AND policyname = 'users_deny_direct_data_api'
            AND permissive = 'RESTRICTIVE'
       )
       OR NOT EXISTS (
         SELECT 1
           FROM pg_policies
          WHERE schemaname = 'public'
            AND tablename = 'venues'
            AND policyname = 'venues_deny_direct_data_api'
            AND permissive = 'RESTRICTIVE'
       )
    THEN
      RAISE EXCEPTION 'Restrictive client-deny policies are missing; refusing partial hardening';
    END IF;

    IF has_column_privilege(client_role, 'public.users', 'role', 'UPDATE')
       OR has_column_privilege(client_role, 'public.users', 'is_admin', 'UPDATE')
       OR has_column_privilege(client_role, 'public.users', 'is_host', 'UPDATE')
       OR has_column_privilege(client_role, 'public.users', 'kyc_doc_url', 'UPDATE')
       OR has_column_privilege(client_role, 'public.users', 'supabase_uid', 'UPDATE')
       OR has_column_privilege(client_role, 'public.venues', 'owner_email', 'SELECT')
       OR has_column_privilege(client_role, 'public.venues', 'owner_phone', 'SELECT')
       OR has_column_privilege(client_role, 'public.venues', 'host_upi_id', 'SELECT')
       OR has_column_privilege(client_role, 'public.venues', 'owner_uid', 'SELECT')
    THEN
      RAISE EXCEPTION 'Sensitive column privileges remain for direct client role %', client_role;
    END IF;
  END LOOP;
END
$verify_client_grants$;
