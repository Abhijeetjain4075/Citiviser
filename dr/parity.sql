-- Canonical schema fingerprints. The same text runs against Production
-- (read-only role) and the local restore target. No row data is returned.
WITH cols AS (
  SELECT md5(string_agg(concat_ws('|', c.relname, a.attnum::text, a.attname,
    format_type(a.atttypid,a.atttypmod), a.attnotnull::text,
    coalesce(pg_get_expr(d.adbin,d.adrelid),''), a.attidentity::text, a.attgenerated::text),
    chr(10) ORDER BY c.relname, a.attnum)) h, count(*) n
  FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid
  JOIN pg_namespace ns ON ns.oid=c.relnamespace
  LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
  WHERE ns.nspname='public' AND c.relkind='r' AND a.attnum>0 AND NOT a.attisdropped
), cons AS (
  SELECT md5(string_agg(concat_ws('|', conrelid::regclass::text, conname, contype::text,
    pg_get_constraintdef(oid)), chr(10) ORDER BY conrelid::regclass::text, conname)) h, count(*) n
  FROM pg_constraint WHERE connamespace='public'::regnamespace
), idx AS (
  SELECT md5(string_agg(concat_ws('|', tablename, indexname, indexdef), chr(10)
    ORDER BY tablename, indexname)) h, count(*) n
  FROM pg_indexes WHERE schemaname='public'
), pol AS (
  SELECT md5(string_agg(concat_ws('|', schemaname, tablename, policyname, cmd,
    coalesce(qual,''), coalesce(with_check,''), array_to_string(roles::text[],',')),
    chr(10) ORDER BY schemaname, tablename, policyname)) h, count(*) n
  FROM pg_policies WHERE schemaname='public'
), fn AS (
  SELECT md5(string_agg(concat_ws('|', p.proname, pg_get_function_identity_arguments(p.oid),
    pg_get_function_result(p.oid), p.prosecdef::text, array_to_string(p.proconfig,','), md5(p.prosrc)),
    chr(10) ORDER BY p.proname, pg_get_function_identity_arguments(p.oid))) h, count(*) n
  FROM pg_proc p JOIN pg_namespace n2 ON n2.oid=p.pronamespace WHERE n2.nspname='public'
), trg AS (
  SELECT md5(string_agg(concat_ws('|', event_object_table, trigger_name, action_timing,
    event_manipulation, action_statement), chr(10) ORDER BY event_object_table, trigger_name,
    event_manipulation)) h, count(*) n
  FROM information_schema.triggers WHERE trigger_schema='public'
), enm AS (
  SELECT md5(string_agg(concat_ws('|', t.typname, e.enumlabel, e.enumsortorder::text), chr(10)
    ORDER BY t.typname, e.enumsortorder)) h, count(*) n
  FROM pg_type t JOIN pg_enum e ON e.enumtypid=t.oid
  JOIN pg_namespace n3 ON n3.oid=t.typnamespace WHERE n3.nspname='public'
), seq AS (
  SELECT md5(string_agg(concat_ws('|', c.relname, s.seqstart::text, s.seqincrement::text,
    s.seqmax::text, s.seqcycle::text), chr(10) ORDER BY c.relname)) h, count(*) n
  FROM pg_sequence s JOIN pg_class c ON c.oid=s.seqrelid
  JOIN pg_namespace n4 ON n4.oid=c.relnamespace WHERE n4.nspname='public'
), rls AS (
  SELECT md5(string_agg(concat_ws('|', c.relname, c.relrowsecurity::text,
    c.relforcerowsecurity::text), chr(10) ORDER BY c.relname)) h, count(*) n
  FROM pg_class c JOIN pg_namespace n5 ON n5.oid=c.relnamespace
  WHERE n5.nspname='public' AND c.relkind='r'
), ext AS (
  SELECT md5(string_agg(concat_ws('|', extname, extversion), chr(10) ORDER BY extname)) h, count(*) n
  FROM pg_extension
), gr AS (
  SELECT count(*) n, md5(string_agg(x, chr(10) ORDER BY x)) h FROM (
    SELECT c.relname||'|'||COALESCE(r.rolname,'PUBLIC')||'|'||a.privilege_type AS x
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    CROSS JOIN LATERAL aclexplode(c.relacl) a LEFT JOIN pg_roles r ON r.oid=a.grantee
    WHERE n.nspname='public' AND c.relkind='r') s
), fgr AS (
  SELECT count(*) n, md5(string_agg(x, chr(10) ORDER BY x)) h FROM (
    SELECT p.proname||'|'||COALESCE(r.rolname,'PUBLIC')||'|'||a.privilege_type AS x
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    CROSS JOIN LATERAL aclexplode(p.proacl) a LEFT JOIN pg_roles r ON r.oid=a.grantee
    WHERE n.nspname='public') s
)
SELECT 'columns' cat, n, h FROM cols
UNION ALL SELECT 'constraints', n, h FROM cons
UNION ALL SELECT 'indexes', n, h FROM idx
UNION ALL SELECT 'policies', n, h FROM pol
UNION ALL SELECT 'functions', n, h FROM fn
UNION ALL SELECT 'triggers', n, h FROM trg
UNION ALL SELECT 'enums', n, h FROM enm
UNION ALL SELECT 'sequences', n, h FROM seq
UNION ALL SELECT 'rls_flags', n, h FROM rls
UNION ALL SELECT 'extensions', n, h FROM ext
UNION ALL SELECT 'table_grants', n, h FROM gr
UNION ALL SELECT 'function_grants', n, h FROM fgr
ORDER BY cat;
