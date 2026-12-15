-- R-03A production preflight. Read-only. Fails closed on any unexpected state.
-- Expected baseline: R-03 production snapshot through migration 0006.
DO $r03a_preflight$
DECLARE
  version_num int := current_setting('server_version_num')::int;
  table_count int;
  index_count int;
  history_count int;
  history_max bigint;
  dup_groups int;
  dup_rows int;
  orphan_rows int;
BEGIN
  IF version_num < 170000 OR version_num >= 180000 THEN
    RAISE EXCEPTION 'R03A preflight: expected PostgreSQL 17.x, got %', version();
  END IF;

  IF current_database() <> 'postgres' THEN
    RAISE EXCEPTION 'R03A preflight: expected database postgres, got %', current_database();
  END IF;

  SELECT count(*) INTO table_count
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p');
  IF table_count <> 14 THEN
    RAISE EXCEPTION 'R03A preflight: expected 14 public tables, got %', table_count;
  END IF;

  SELECT count(*) INTO index_count
    FROM pg_index i
    JOIN pg_class c ON c.oid = i.indexrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public';
  IF index_count <> 48 THEN
    RAISE EXCEPTION 'R03A preflight: expected 48 public indexes, got %', index_count;
  END IF;

  IF to_regclass('drizzle.__drizzle_migrations') IS NULL THEN
    RAISE EXCEPTION 'R03A preflight: drizzle.__drizzle_migrations is missing';
  END IF;

  SELECT count(*), max(created_at) INTO history_count, history_max
    FROM drizzle.__drizzle_migrations;
  IF history_count <> 7 OR history_max IS DISTINCT FROM 1791300000000 THEN
    RAISE EXCEPTION 'R03A preflight: expected 7 migrations through 0006 (max 1791300000000), got count %, max %',
      history_count, history_max;
  END IF;

  IF (SELECT format_type(a.atttypid, a.atttypmod)
        FROM pg_attribute a
       WHERE a.attrelid = 'public.bookings'::regclass
         AND a.attname = 'total_amount' AND NOT a.attisdropped) <> 'text' THEN
    RAISE EXCEPTION 'R03A preflight: bookings.total_amount is no longer text';
  END IF;

  IF (SELECT format_type(a.atttypid, a.atttypmod)
        FROM pg_attribute a
       WHERE a.attrelid = 'public.venues'::regclass
         AND a.attname = 'price' AND NOT a.attisdropped) <> 'text' THEN
    RAISE EXCEPTION 'R03A preflight: venues.price is no longer text';
  END IF;

  SELECT count(*), COALESCE(sum(rows_in_group), 0)
    INTO dup_groups, dup_rows
    FROM (
      SELECT count(*) AS rows_in_group
        FROM public.venues
       WHERE deleted_at IS NULL
       GROUP BY slug
      HAVING count(*) > 1
    ) d;
  IF dup_groups <> 2 OR dup_rows <> 4 THEN
    RAISE EXCEPTION 'R03A preflight: expected 2 duplicate live venue-slug groups / 4 rows, got % groups / % rows',
      dup_groups, dup_rows;
  END IF;

  SELECT count(*) INTO orphan_rows
    FROM public.error_logs e
   WHERE e.user_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = e.user_id);
  IF orphan_rows <> 2 THEN
    RAISE EXCEPTION 'R03A preflight: expected 2 orphan error_logs.user_id rows, got %', orphan_rows;
  END IF;

  IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND NOT c.relrowsecurity) <> 0 THEN
    RAISE EXCEPTION 'R03A preflight: a public table has RLS disabled';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated')
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    RAISE EXCEPTION 'R03A preflight: expected Supabase roles are missing';
  END IF;
END
$r03a_preflight$;
