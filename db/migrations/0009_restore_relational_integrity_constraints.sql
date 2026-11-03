-- 0009_restore_relational_integrity_constraints.sql
--
-- Production migration history does not contain the original 0000 baseline
-- migration, so its Drizzle-declared foreign keys are absent from production.
-- Reintroduce only relationships with verified parent rows and reviewed
-- deletion semantics. No user identity is inferred from email or legacy UID.
--
-- error_logs.user_id is deliberately excluded: three existing values match
-- neither users.id, users.firebase_uid nor users.supabase_uid. Resolve or allow
-- those operational logs to expire before adding that FK.
--
-- audit_log.actor_uid and moderation_logs.author_uid deliberately remain
-- historical actor snapshots; they must not prevent retention or erasure of
-- a profile. UTR ledger references, by contrast, protect payment evidence.

DO $preflight$
DECLARE
  fk record;
  orphan_count bigint;
  missing_column text;
BEGIN
  FOR fk IN
    SELECT *
      FROM (VALUES
        ('venue_reviews', 'venue_id', 'venues', 'id'),
        ('venue_reviews', 'author_uid', 'users', 'id'),
        ('venues', 'owner_uid', 'users', 'id'),
        ('bookings', 'venue_id', 'venues', 'id'),
        ('bookings', 'lead_id', 'leads', 'id'),
        ('bookings', 'owner_uid', 'users', 'id'),
        ('bookings', 'guest_uid', 'users', 'id'),
        ('leads', 'venue_id', 'venues', 'id'),
        ('leads', 'owner_uid', 'users', 'id'),
        ('leads', 'guest_uid', 'users', 'id'),
        ('blogs', 'verified_by', 'users', 'id'),
        ('blogs', 'author_uid', 'users', 'id'),
        ('notifications', 'uid', 'users', 'id'),
        ('utr_ledger', 'booking_id', 'bookings', 'id'),
        ('utr_ledger', 'lead_id', 'leads', 'id'),
        ('utr_ledger', 'guest_uid', 'users', 'id'),
        ('notifications', 'venue_id', 'venues', 'id'),
        ('notifications', 'booking_id', 'bookings', 'id')
      ) AS relations(child_table, child_column, parent_table, parent_column)
  LOOP
    SELECT format('%I.%I', fk.child_table, fk.child_column)
      INTO missing_column
     WHERE NOT EXISTS (
       SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = fk.child_table
          AND column_name = fk.child_column
     );

    IF missing_column IS NOT NULL THEN
      RAISE EXCEPTION '0009 preflight: required child column %.% does not exist',
        fk.child_table, fk.child_column;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = fk.parent_table
         AND column_name = fk.parent_column
    ) THEN
      RAISE EXCEPTION '0009 preflight: required parent column %.% does not exist',
        fk.parent_table, fk.parent_column;
    END IF;

    EXECUTE format(
      'SELECT count(*)
         FROM public.%I AS child
        WHERE child.%I IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM public.%I AS parent
             WHERE parent.%I = child.%I
          )',
      fk.child_table,
      fk.child_column,
      fk.parent_table,
      fk.parent_column,
      fk.child_column
    )
    INTO orphan_count;

    IF orphan_count > 0 THEN
      RAISE EXCEPTION '0009 preflight refused: %.% has % orphan rows referencing %.%',
        fk.child_table, fk.child_column, orphan_count, fk.parent_table, fk.parent_column;
    END IF;
  END LOOP;
END
$preflight$;

-- Supporting indexes for child-side FK lookups. A foreign key does not
-- automatically create an index on the referencing columns. Existing
-- leading-column indexes are retained; these cover the missing access paths.
CREATE INDEX IF NOT EXISTS venue_reviews_venue_idx
  ON public.venue_reviews (venue_id, created_at DESC);
CREATE INDEX IF NOT EXISTS venue_reviews_author_idx
  ON public.venue_reviews (author_uid);

CREATE INDEX IF NOT EXISTS bookings_lead_idx
  ON public.bookings (lead_id)
  WHERE lead_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS blogs_verified_by_idx
  ON public.blogs (verified_by);
CREATE INDEX IF NOT EXISTS blogs_author_uid_idx
  ON public.blogs (author_uid);

CREATE INDEX IF NOT EXISTS notifications_venue_id_idx
  ON public.notifications (venue_id);
CREATE INDEX IF NOT EXISTS notifications_booking_id_idx
  ON public.notifications (booking_id);

CREATE INDEX IF NOT EXISTS utr_ledger_booking_id_idx
  ON public.utr_ledger (booking_id);
CREATE INDEX IF NOT EXISTS utr_ledger_lead_id_idx
  ON public.utr_ledger (lead_id);
CREATE INDEX IF NOT EXISTS utr_ledger_guest_uid_idx
  ON public.utr_ledger (guest_uid);

-- Add constraints as NOT VALID first. This installs enforcement for new/changed
-- rows with shorter initial lock duration; explicit validation follows below.
DO $add_foreign_keys$
DECLARE
  fk record;
BEGIN
  FOR fk IN
    SELECT *
      FROM (VALUES
        ('venue_reviews', 'venue_reviews_venue_id_venues_id_fk', 'venue_id', 'venues', 'id', 'CASCADE'),
        ('venue_reviews', 'venue_reviews_author_uid_users_id_fk', 'author_uid', 'users', 'id', 'SET NULL'),
        ('venues', 'venues_owner_uid_users_id_fk', 'owner_uid', 'users', 'id', 'SET NULL'),
        ('bookings', 'bookings_venue_id_venues_id_fk', 'venue_id', 'venues', 'id', 'RESTRICT'),
        ('bookings', 'bookings_lead_id_leads_id_fk', 'lead_id', 'leads', 'id', 'SET NULL'),
        ('bookings', 'bookings_owner_uid_users_id_fk', 'owner_uid', 'users', 'id', 'RESTRICT'),
        ('bookings', 'bookings_guest_uid_users_id_fk', 'guest_uid', 'users', 'id', 'RESTRICT'),
        ('leads', 'leads_venue_id_venues_id_fk', 'venue_id', 'venues', 'id', 'CASCADE'),
        ('leads', 'leads_owner_uid_users_id_fk', 'owner_uid', 'users', 'id', 'SET NULL'),
        ('leads', 'leads_guest_uid_users_id_fk', 'guest_uid', 'users', 'id', 'SET NULL'),
        ('blogs', 'blogs_verified_by_users_id_fk', 'verified_by', 'users', 'id', 'SET NULL'),
        ('blogs', 'blogs_author_uid_users_id_fk', 'author_uid', 'users', 'id', 'SET NULL'),
        ('notifications', 'notifications_uid_users_id_fk', 'uid', 'users', 'id', 'CASCADE'),
        ('utr_ledger', 'utr_ledger_booking_id_bookings_id_fk', 'booking_id', 'bookings', 'id', 'RESTRICT'),
        ('utr_ledger', 'utr_ledger_lead_id_leads_id_fk', 'lead_id', 'leads', 'id', 'SET NULL'),
        ('utr_ledger', 'utr_ledger_guest_uid_users_id_fk', 'guest_uid', 'users', 'id', 'RESTRICT'),
        ('notifications', 'notifications_venue_id_venues_id_fk', 'venue_id', 'venues', 'id', 'SET NULL'),
        ('notifications', 'notifications_booking_id_bookings_id_fk', 'booking_id', 'bookings', 'id', 'SET NULL')
      ) AS relations(child_table, constraint_name, child_column, parent_table, parent_column, delete_action)
  LOOP
    IF NOT EXISTS (
      SELECT 1
        FROM pg_constraint
       WHERE conrelid = format('public.%I', fk.child_table)::regclass
         AND conname = fk.constraint_name
    ) THEN
      EXECUTE format(
        'ALTER TABLE public.%I
           ADD CONSTRAINT %I
           FOREIGN KEY (%I)
           REFERENCES public.%I (%I)
           ON DELETE %s
           NOT VALID',
        fk.child_table,
        fk.constraint_name,
        fk.child_column,
        fk.parent_table,
        fk.parent_column,
        fk.delete_action
      );
    END IF;
  END LOOP;
END
$add_foreign_keys$;

-- Validate each FK after installation. Any unexpected production data drift
-- aborts the migration instead of leaving a silently unvalidated constraint.
DO $validate_foreign_keys$
DECLARE
  fk record;
BEGIN
  FOR fk IN
    SELECT *
      FROM (VALUES
        ('venue_reviews', 'venue_reviews_venue_id_venues_id_fk'),
        ('venue_reviews', 'venue_reviews_author_uid_users_id_fk'),
        ('venues', 'venues_owner_uid_users_id_fk'),
        ('bookings', 'bookings_venue_id_venues_id_fk'),
        ('bookings', 'bookings_lead_id_leads_id_fk'),
        ('bookings', 'bookings_owner_uid_users_id_fk'),
        ('bookings', 'bookings_guest_uid_users_id_fk'),
        ('leads', 'leads_venue_id_venues_id_fk'),
        ('leads', 'leads_owner_uid_users_id_fk'),
        ('leads', 'leads_guest_uid_users_id_fk'),
        ('blogs', 'blogs_verified_by_users_id_fk'),
        ('blogs', 'blogs_author_uid_users_id_fk'),
        ('notifications', 'notifications_uid_users_id_fk'),
        ('utr_ledger', 'utr_ledger_booking_id_bookings_id_fk'),
        ('utr_ledger', 'utr_ledger_lead_id_leads_id_fk'),
        ('utr_ledger', 'utr_ledger_guest_uid_users_id_fk'),
        ('notifications', 'notifications_venue_id_venues_id_fk'),
        ('notifications', 'notifications_booking_id_bookings_id_fk')
      ) AS relations(child_table, constraint_name)
  LOOP
    EXECUTE format(
      'ALTER TABLE public.%I VALIDATE CONSTRAINT %I',
      fk.child_table,
      fk.constraint_name
    );
  END LOOP;
END
$validate_foreign_keys$;

DO $verify$
DECLARE
  fk record;
  actual_count integer := 0;
  expected_count integer := 18;
  expected_delete_code "char";
BEGIN
  FOR fk IN
    SELECT *
      FROM (VALUES
        ('venue_reviews', 'venue_reviews_venue_id_venues_id_fk', 'venue_id', 'venues', 'id', 'CASCADE'),
        ('venue_reviews', 'venue_reviews_author_uid_users_id_fk', 'author_uid', 'users', 'id', 'SET NULL'),
        ('venues', 'venues_owner_uid_users_id_fk', 'owner_uid', 'users', 'id', 'SET NULL'),
        ('bookings', 'bookings_venue_id_venues_id_fk', 'venue_id', 'venues', 'id', 'RESTRICT'),
        ('bookings', 'bookings_lead_id_leads_id_fk', 'lead_id', 'leads', 'id', 'SET NULL'),
        ('bookings', 'bookings_owner_uid_users_id_fk', 'owner_uid', 'users', 'id', 'RESTRICT'),
        ('bookings', 'bookings_guest_uid_users_id_fk', 'guest_uid', 'users', 'id', 'RESTRICT'),
        ('leads', 'leads_venue_id_venues_id_fk', 'venue_id', 'venues', 'id', 'CASCADE'),
        ('leads', 'leads_owner_uid_users_id_fk', 'owner_uid', 'users', 'id', 'SET NULL'),
        ('leads', 'leads_guest_uid_users_id_fk', 'guest_uid', 'users', 'id', 'SET NULL'),
        ('blogs', 'blogs_verified_by_users_id_fk', 'verified_by', 'users', 'id', 'SET NULL'),
        ('blogs', 'blogs_author_uid_users_id_fk', 'author_uid', 'users', 'id', 'SET NULL'),
        ('notifications', 'notifications_uid_users_id_fk', 'uid', 'users', 'id', 'CASCADE'),
        ('utr_ledger', 'utr_ledger_booking_id_bookings_id_fk', 'booking_id', 'bookings', 'id', 'RESTRICT'),
        ('utr_ledger', 'utr_ledger_lead_id_leads_id_fk', 'lead_id', 'leads', 'id', 'SET NULL'),
        ('utr_ledger', 'utr_ledger_guest_uid_users_id_fk', 'guest_uid', 'users', 'id', 'RESTRICT'),
        ('notifications', 'notifications_venue_id_venues_id_fk', 'venue_id', 'venues', 'id', 'SET NULL'),
        ('notifications', 'notifications_booking_id_bookings_id_fk', 'booking_id', 'bookings', 'id', 'SET NULL')
      ) AS relations(child_table, constraint_name, child_column, parent_table, parent_column, delete_action)
  LOOP
    expected_delete_code := CASE fk.delete_action
      WHEN 'CASCADE' THEN 'c'
      WHEN 'RESTRICT' THEN 'r'
      WHEN 'SET NULL' THEN 'n'
      ELSE NULL
    END;

    IF NOT EXISTS (
      SELECT 1
        FROM pg_constraint c
        JOIN pg_attribute child_attr
          ON child_attr.attrelid = c.conrelid
         AND child_attr.attname = fk.child_column
         AND NOT child_attr.attisdropped
        JOIN pg_attribute parent_attr
          ON parent_attr.attrelid = c.confrelid
         AND parent_attr.attname = fk.parent_column
         AND NOT parent_attr.attisdropped
       WHERE c.conrelid = format('public.%I', fk.child_table)::regclass
         AND c.confrelid = format('public.%I', fk.parent_table)::regclass
         AND c.conname = fk.constraint_name
         AND c.contype = 'f'
         AND c.convalidated
         AND c.confdeltype = expected_delete_code
         AND c.conkey::smallint[] = ARRAY[child_attr.attnum]::smallint[]
         AND c.confkey::smallint[] = ARRAY[parent_attr.attnum]::smallint[]
    ) THEN
      RAISE EXCEPTION '0009 verification failed: foreign key % does not match expected %.% -> %.% ON DELETE %',
        fk.constraint_name, fk.child_table, fk.child_column, fk.parent_table, fk.parent_column, fk.delete_action;
    END IF;

    actual_count := actual_count + 1;
  END LOOP;

  IF actual_count <> expected_count THEN
    RAISE EXCEPTION '0009 verification failed: expected % foreign keys, checked %',
      expected_count, actual_count;
  END IF;
END
$verify$;

DO $verify_fk_supporting_indexes$
DECLARE
  idx record;
  verified_count integer := 0;
  expected_count integer := 10;
BEGIN
  FOR idx IN
    SELECT *
      FROM (VALUES
        ('venue_reviews', 'venue_reviews_venue_idx', 'venue_id'),
        ('venue_reviews', 'venue_reviews_author_idx', 'author_uid'),
        ('bookings', 'bookings_lead_idx', 'lead_id'),
        ('blogs', 'blogs_verified_by_idx', 'verified_by'),
        ('blogs', 'blogs_author_uid_idx', 'author_uid'),
        ('notifications', 'notifications_venue_id_idx', 'venue_id'),
        ('notifications', 'notifications_booking_id_idx', 'booking_id'),
        ('utr_ledger', 'utr_ledger_booking_id_idx', 'booking_id'),
        ('utr_ledger', 'utr_ledger_lead_id_idx', 'lead_id'),
        ('utr_ledger', 'utr_ledger_guest_uid_idx', 'guest_uid')
      ) AS indexes(table_name, index_name, leading_column)
  LOOP
    IF NOT EXISTS (
      SELECT 1
        FROM pg_class table_class
        JOIN pg_namespace table_namespace
          ON table_namespace.oid = table_class.relnamespace
        JOIN pg_class index_class
          ON index_class.relnamespace = table_namespace.oid
        JOIN pg_index i
          ON i.indexrelid = index_class.oid
         AND i.indrelid = table_class.oid
        JOIN pg_attribute indexed_column
          ON indexed_column.attrelid = table_class.oid
         AND indexed_column.attname = idx.leading_column
         AND NOT indexed_column.attisdropped
       WHERE table_namespace.nspname = 'public'
         AND table_class.relname = idx.table_name
         AND index_class.relname = idx.index_name
         AND index_class.relkind = 'i'
         AND i.indisvalid
         AND i.indisready
         AND i.indislive
         AND i.indnkeyatts >= 1
         AND i.indkey[0] = indexed_column.attnum
    ) THEN
      RAISE EXCEPTION '0009 verification failed: supporting index %.% must be valid, ready and lead with column %',
        idx.table_name, idx.index_name, idx.leading_column;
    END IF;

    verified_count := verified_count + 1;
  END LOOP;

  IF verified_count <> expected_count THEN
    RAISE EXCEPTION '0009 verification failed: expected % supporting indexes, checked %',
      expected_count, verified_count;
  END IF;
END
$verify_fk_supporting_indexes$;
