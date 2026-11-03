DO $verify$
DECLARE
  fk_count integer;
  invalid_index_count integer;
BEGIN
  SELECT count(*)::int INTO fk_count
  FROM pg_constraint
  WHERE connamespace = 'public'::regnamespace
    AND contype = 'f'
    AND conname IN (
      'venue_reviews_venue_id_venues_id_fk',
      'venue_reviews_author_uid_users_id_fk',
      'venues_owner_uid_users_id_fk',
      'bookings_venue_id_venues_id_fk',
      'bookings_lead_id_leads_id_fk',
      'bookings_owner_uid_users_id_fk',
      'bookings_guest_uid_users_id_fk',
      'leads_venue_id_venues_id_fk',
      'leads_owner_uid_users_id_fk',
      'leads_guest_uid_users_id_fk',
      'blogs_verified_by_users_id_fk',
      'blogs_author_uid_users_id_fk',
      'notifications_uid_users_id_fk',
      'utr_ledger_booking_id_bookings_id_fk',
      'utr_ledger_lead_id_leads_id_fk',
      'utr_ledger_guest_uid_users_id_fk',
      'notifications_venue_id_venues_id_fk',
      'notifications_booking_id_bookings_id_fk'
    );

  IF fk_count <> 18 THEN
    RAISE EXCEPTION 'Expected 18 relational constraints, found %', fk_count;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE connamespace = 'public'::regnamespace
      AND conname = 'error_logs_user_id_users_id_fk'
  ) THEN
    RAISE EXCEPTION 'error_logs.user_id must remain an unresolved legacy snapshot';
  END IF;

  SELECT count(*)::int INTO invalid_index_count
  FROM (VALUES
    ('venue_reviews_venue_idx'),
    ('venue_reviews_author_idx'),
    ('bookings_lead_idx'),
    ('blogs_verified_by_idx'),
    ('blogs_author_uid_idx'),
    ('notifications_venue_id_idx'),
    ('notifications_booking_id_idx'),
    ('utr_ledger_booking_id_idx'),
    ('utr_ledger_lead_id_idx'),
    ('utr_ledger_guest_uid_idx')
  ) AS expected(index_name)
  WHERE NOT EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_index i ON i.indexrelid = c.oid
    WHERE c.relnamespace = 'public'::regnamespace
      AND c.relname = expected.index_name
      AND c.relkind = 'i'
      AND i.indisvalid AND i.indisready AND i.indislive
  );

  IF invalid_index_count <> 0 THEN
    RAISE EXCEPTION 'Missing or invalid FK supporting indexes: %', invalid_index_count;
  END IF;
END
$verify$;
