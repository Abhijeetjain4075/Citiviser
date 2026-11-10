-- Executed only after migration 0010 in the disposable PostgreSQL 17 CI database.
CREATE TABLE public.postgrest_future_acl_probe (id integer PRIMARY KEY);
CREATE SEQUENCE public.postgrest_future_acl_probe_seq;
CREATE FUNCTION public.postgrest_future_acl_probe()
RETURNS integer
LANGUAGE sql
AS $$ SELECT 1 $$;

DO $verify_future_defaults$
BEGIN
  IF has_table_privilege('anon', 'public.postgrest_future_acl_probe', 'SELECT')
     OR has_table_privilege('authenticated', 'public.postgrest_future_acl_probe', 'SELECT')
     OR has_any_column_privilege('anon', 'public.postgrest_future_acl_probe', 'SELECT')
     OR has_any_column_privilege('authenticated', 'public.postgrest_future_acl_probe', 'SELECT')
  THEN
    RAISE EXCEPTION 'New public table inherited browser-role privileges after migration 0010';
  END IF;

  IF has_sequence_privilege('anon', 'public.postgrest_future_acl_probe_seq', 'USAGE')
     OR has_sequence_privilege('authenticated', 'public.postgrest_future_acl_probe_seq', 'USAGE')
  THEN
    RAISE EXCEPTION 'New public sequence inherited browser-role privileges after migration 0010';
  END IF;

  IF has_function_privilege('anon', 'public.postgrest_future_acl_probe()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.postgrest_future_acl_probe()', 'EXECUTE')
     OR EXISTS (
       SELECT 1
         FROM pg_proc p
         JOIN pg_namespace n ON n.oid = p.pronamespace
         CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
        WHERE n.nspname = 'public'
          AND p.proname = 'postgrest_future_acl_probe'
          AND a.grantee = 0
          AND a.privilege_type = 'EXECUTE'
     )
  THEN
    RAISE EXCEPTION 'New public function inherited browser/PUBLIC execute after migration 0010';
  END IF;

  IF NOT has_table_privilege('service_role', 'public.postgrest_future_acl_probe', 'SELECT')
     OR NOT has_sequence_privilege('service_role', 'public.postgrest_future_acl_probe_seq', 'USAGE')
     OR NOT has_function_privilege('service_role', 'public.postgrest_future_acl_probe()', 'EXECUTE')
  THEN
    RAISE EXCEPTION 'New public objects did not preserve server-only service_role defaults';
  END IF;
END
$verify_future_defaults$;
