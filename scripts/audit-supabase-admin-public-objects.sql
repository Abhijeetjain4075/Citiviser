-- Read-only Supabase public-schema default-ACL / supabase_admin audit.
-- Safe to run in Supabase SQL Editor or with psql.
-- This script performs SELECTs only; it does not change grants, ownership,
-- schemas, extensions, or any database objects.

-- 1. Public relations and routines actually owned by supabase_admin.
--    Extension membership is shown separately so operators can distinguish
--    platform/extension objects from application-owned objects.
WITH public_relations AS (
  SELECT
    CASE c.relkind
      WHEN 'r' THEN 'table'
      WHEN 'p' THEN 'partitioned table'
      WHEN 'v' THEN 'view'
      WHEN 'm' THEN 'materialized view'
      WHEN 'f' THEN 'foreign table'
      WHEN 'S' THEN 'sequence'
      ELSE c.relkind::text
    END AS object_type,
    n.nspname AS schema_name,
    c.relname AS object_name,
    pg_get_userbyid(c.relowner) AS owner_name,
    e.extname AS extension_name,
    CASE WHEN c.relkind = 'S'
      THEN has_sequence_privilege('anon', c.oid, 'USAGE')
      ELSE has_table_privilege('anon', c.oid, 'SELECT')
    END AS anon_read_or_use,
    CASE WHEN c.relkind = 'S'
      THEN has_sequence_privilege('authenticated', c.oid, 'USAGE')
      ELSE has_table_privilege('authenticated', c.oid, 'SELECT')
    END AS authenticated_read_or_use
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  LEFT JOIN pg_depend dep
    ON dep.classid = 'pg_class'::regclass
   AND dep.objid = c.oid
   AND dep.refclassid = 'pg_extension'::regclass
   AND dep.deptype = 'e'
  LEFT JOIN pg_extension e ON e.oid = dep.refobjid
  WHERE n.nspname = 'public'
    AND c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S')
    AND c.relowner = to_regrole('supabase_admin')
),
public_routines AS (
  SELECT
    CASE p.prokind
      WHEN 'p' THEN 'procedure'
      WHEN 'a' THEN 'aggregate'
      ELSE 'function'
    END AS object_type,
    n.nspname AS schema_name,
    p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' AS object_name,
    pg_get_userbyid(p.proowner) AS owner_name,
    e.extname AS extension_name,
    has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_read_or_use,
    has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_read_or_use
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  LEFT JOIN pg_depend dep
    ON dep.classid = 'pg_proc'::regclass
   AND dep.objid = p.oid
   AND dep.refclassid = 'pg_extension'::regclass
   AND dep.deptype = 'e'
  LEFT JOIN pg_extension e ON e.oid = dep.refobjid
  WHERE n.nspname = 'public'
    AND p.proowner = to_regrole('supabase_admin')
)
SELECT *
FROM (
  SELECT * FROM public_relations
  UNION ALL
  SELECT * FROM public_routines
) objects
ORDER BY object_type, object_name;

-- 2. Installed extensions and their schema/owner. Prefer a non-public schema
--    such as "extensions" where the extension supports it.
SELECT
  e.extname AS extension_name,
  n.nspname AS extension_schema,
  pg_get_userbyid(e.extowner) AS extension_owner,
  e.extrelocatable
FROM pg_extension e
LEFT JOIN pg_namespace n ON n.oid = e.extnamespace
ORDER BY e.extname;

-- 3. Default ACL entries for postgres and supabase_admin in public.
--    The supabase_admin entries are platform-managed and cannot be changed
--    by the project's postgres role. They apply only to objects that
--    supabase_admin creates.
SELECT
  pg_get_userbyid(d.defaclrole) AS creator_role,
  CASE d.defaclobjtype
    WHEN 'r' THEN 'tables'
    WHEN 'S' THEN 'sequences'
    WHEN 'f' THEN 'functions'
    ELSE d.defaclobjtype::text
  END AS object_type,
  CASE a.grantee
    WHEN 0 THEN 'PUBLIC'
    ELSE pg_get_userbyid(a.grantee)
  END AS grantee,
  string_agg(a.privilege_type, ', ' ORDER BY a.privilege_type) AS privileges
FROM pg_default_acl d
CROSS JOIN LATERAL aclexplode(d.defaclacl) a
WHERE d.defaclnamespace = 'public'::regnamespace
  AND d.defaclrole IN (
    to_regrole('postgres'),
    to_regrole('supabase_admin')
  )
  AND a.grantee <> d.defaclrole
GROUP BY 1, 2, 3
ORDER BY 1, 2, 3;

-- 4. Capability boundary: postgres cannot assume or alter the reserved role.
SELECT
  pg_has_role('postgres', 'supabase_admin', 'MEMBER') AS postgres_is_supabase_admin_member,
  pg_has_role('postgres', 'supabase_admin', 'USAGE') AS postgres_can_set_supabase_admin_role;
