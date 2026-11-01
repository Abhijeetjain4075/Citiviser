-- Assertions for the disposable PostgreSQL 17 migration contract.
DO $verify$
DECLARE
  index_definition text;
BEGIN
  IF has_table_privilege('anon', 'public.users', 'SELECT')
     OR has_table_privilege('anon', 'public.users', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.users', 'SELECT')
     OR has_table_privilege('authenticated', 'public.users', 'UPDATE')
     OR has_table_privilege('anon', 'public.venues', 'SELECT')
     OR has_table_privilege('authenticated', 'public.venues', 'SELECT')
  THEN
    RAISE EXCEPTION 'Browser-role table grants remain after migration 0007';
  END IF;

  IF has_column_privilege('authenticated', 'public.users', 'role', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.users', 'is_admin', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.users', 'is_host', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.users', 'kyc_doc_url', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.users', 'supabase_uid', 'UPDATE')
     OR has_column_privilege('anon', 'public.venues', 'owner_email', 'SELECT')
     OR has_column_privilege('anon', 'public.venues', 'owner_phone', 'SELECT')
     OR has_column_privilege('anon', 'public.venues', 'host_upi_id', 'SELECT')
     OR has_column_privilege('anon', 'public.venues', 'owner_uid', 'SELECT')
  THEN
    RAISE EXCEPTION 'Sensitive browser-role column grants remain after migration 0007';
  END IF;

  IF NOT has_table_privilege('service_role', 'public.users', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.venues', 'UPDATE')
  THEN
    RAISE EXCEPTION 'Migration 0007 unexpectedly removed service_role privileges';
  END IF;

  IF NOT (
    SELECT relrowsecurity
    FROM pg_class
    WHERE oid = 'public.users'::regclass
  ) OR NOT (
    SELECT relrowsecurity
    FROM pg_class
    WHERE oid = 'public.venues'::regclass
  ) THEN
    RAISE EXCEPTION 'RLS is not enabled on users and venues';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'users'
      AND policyname = 'users_deny_direct_data_api'
      AND permissive = 'RESTRICTIVE'
      AND cmd = 'ALL'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'venues'
      AND policyname = 'venues_deny_direct_data_api'
      AND permissive = 'RESTRICTIVE'
      AND cmd = 'ALL'
  ) THEN
    RAISE EXCEPTION 'Restrictive users/venues deny policies are missing';
  END IF;

  SELECT indexdef INTO index_definition
  FROM pg_indexes
  WHERE schemaname = 'public'
    AND tablename = 'leads'
    AND indexname = 'leads_admin_queue_idx';

  IF index_definition IS NULL
     OR position('(created_at DESC, id DESC)' IN index_definition) = 0
     OR position('WHERE (deleted_at IS NULL)' IN index_definition) = 0
  THEN
    RAISE EXCEPTION 'Admin queue index definition does not match the keyset query: %', index_definition;
  END IF;
END
$verify$;
