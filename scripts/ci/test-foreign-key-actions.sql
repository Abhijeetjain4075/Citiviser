-- Regression tests for migration 0012 FK ON DELETE behaviour.
-- All IDs are unique to the disposable CI database.

INSERT INTO public.users (id, name, email, role, is_host)
VALUES
  ('ci-fk-delete-user', 'FK Delete User', 'ci-fk-delete-user@example.test', 'customer', false),
  ('ci-fk-payment-owner', 'FK Payment Owner', 'ci-fk-payment-owner@example.test', 'host', true),
  ('ci-fk-payment-guest', 'FK Payment Guest', 'ci-fk-payment-guest@example.test', 'customer', false);

INSERT INTO public.venues
  (id, listing_type, property_name, property_type, slug, price, owner_uid, status)
VALUES
  ('ci-fk-delete-venue', 'Venue', 'FK Delete Venue', 'Banquet Hall', 'ci-fk-delete-venue', '1000', 'ci-fk-delete-user', 'pending'),
  ('ci-fk-payment-venue', 'Venue', 'FK Payment Venue', 'Banquet Hall', 'ci-fk-payment-venue', '1000', 'ci-fk-payment-owner', 'published');

INSERT INTO public.leads
  (id, venue_id, owner_uid, guest_uid, guest_name, guest_email, guest_phone,
   event_date, guest_count, event_type, status)
VALUES
  ('ci-fk-delete-lead', 'ci-fk-delete-venue', 'ci-fk-delete-user', 'ci-fk-delete-user',
   'FK Delete User', 'ci-fk-delete-user@example.test', '9876500001',
   '2027-04-01', 2, 'Wedding', 'new'),
  ('ci-fk-payment-lead', 'ci-fk-payment-venue', 'ci-fk-payment-owner', 'ci-fk-payment-guest',
   'FK Payment Guest', 'ci-fk-payment-guest@example.test', '9876500002',
   '2027-04-10', 2, 'Wedding', 'new');

INSERT INTO public.venue_reviews (id, venue_id, author_uid, author_name, rating, text)
VALUES ('ci-fk-delete-review', 'ci-fk-delete-venue', 'ci-fk-delete-user', 'FK Delete User', 5, 'fixture');

-- Keep historical audit actors as snapshots; they intentionally have no FK.
INSERT INTO public.audit_log
  (id, actor_uid, actor_email, action, target_type, target_id)
VALUES
  ('ci-fk-delete-audit', 'ci-fk-delete-user', 'ci-fk-delete-user@example.test',
   'test.user_delete', 'user', 'ci-fk-delete-user');

INSERT INTO public.moderation_logs
  (id, type, doc_id, author_uid, decision)
VALUES
  ('ci-fk-delete-moderation', 'test', 'ci-fk-delete-user', 'ci-fk-delete-user', 'fixture');

-- Four orphan fixtures are seeded before migration 0012 by the migration
-- contract runner. They must remain unchanged; no email/UID guessing is safe.

INSERT INTO public.blogs
  (id, slug, title, body, status, author_uid, verified_by, author_name, published_at)
VALUES
  ('ci-fk-delete-blog', 'ci-fk-delete-user-blog', 'FK Delete User Blog', 'fixture',
   'draft', 'ci-fk-delete-user', 'ci-fk-delete-user', 'FK Delete User', now());

INSERT INTO public.notifications
  (id, uid, type, title, message, venue_id)
VALUES
  ('ci-fk-delete-user-notification', 'ci-fk-delete-user', 'general', 'User fixture', 'User fixture', 'ci-fk-delete-venue'),
  ('ci-fk-delete-venue-notification', 'ci-stay-host', 'general', 'Venue fixture', 'Venue fixture', 'ci-fk-delete-venue');

INSERT INTO public.bookings
  (id, venue_id, venue_name, owner_uid, owner_email, host_upi_id,
   guest_uid, guest_name, guest_email, guest_phone,
   event_date, time_slot, guest_count, event_type,
   total_amount, advance_amount, balance_amount, status, lead_id)
VALUES
  ('ci-fk-payment-booking', 'ci-fk-payment-venue', 'FK Payment Venue',
   'ci-fk-payment-owner', 'ci-fk-payment-owner@example.test', 'ci-fk-payment-owner@upi',
   'ci-fk-payment-guest', 'FK Payment Guest', 'ci-fk-payment-guest@example.test', '9876500002',
   '2027-04-10', '18:00', 2, 'Wedding', '1000', '200', '800', 'slot_locked', 'ci-fk-payment-lead'),
  ('ci-fk-notified-booking', 'ci-fk-payment-venue', 'FK Payment Venue',
   'ci-fk-payment-owner', 'ci-fk-payment-owner@example.test', 'ci-fk-payment-owner@upi',
   'ci-fk-payment-guest', 'FK Payment Guest', 'ci-fk-payment-guest@example.test', '9876500002',
   '2027-04-11', '18:00', 2, 'Wedding', '1000', '200', '800', 'slot_locked', NULL);

INSERT INTO public.utr_ledger (utr, booking_id, lead_id, guest_uid, status)
VALUES ('CI-FK-TEST-UTR', 'ci-fk-payment-booking', 'ci-fk-payment-lead', 'ci-fk-payment-guest', 'held');

INSERT INTO public.notifications (id, uid, type, title, message, booking_id)
VALUES ('ci-fk-notified-booking-notification', 'ci-fk-payment-owner', 'general',
        'Booking fixture', 'Booking fixture', 'ci-fk-notified-booking');

DO $fk_delete_behavior$
DECLARE
  caught_fk boolean;
BEGIN
  DELETE FROM public.users WHERE id = 'ci-fk-delete-user';

  IF NOT EXISTS (SELECT 1 FROM public.venues WHERE id = 'ci-fk-delete-venue' AND owner_uid IS NULL) THEN
    RAISE EXCEPTION 'Deleting a user must SET NULL venues.owner_uid';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.leads WHERE id = 'ci-fk-delete-lead' AND owner_uid IS NULL AND guest_uid IS NULL) THEN
    RAISE EXCEPTION 'Deleting a user must SET NULL lead owner/guest attribution';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.venue_reviews WHERE id = 'ci-fk-delete-review' AND author_uid IS NULL) THEN
    RAISE EXCEPTION 'Deleting a user must SET NULL review author attribution';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.blogs WHERE id = 'ci-fk-delete-blog' AND author_uid IS NULL AND verified_by IS NULL) THEN
    RAISE EXCEPTION 'Deleting a user must SET NULL blog author/verifier attribution';
  END IF;
  IF EXISTS (SELECT 1 FROM public.notifications WHERE id = 'ci-fk-delete-user-notification') THEN
    RAISE EXCEPTION 'Deleting a user must cascade their notifications';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.audit_log
     WHERE id = 'ci-fk-delete-audit' AND actor_uid = 'ci-fk-delete-user'
  ) OR NOT EXISTS (
    SELECT 1 FROM public.moderation_logs
     WHERE id = 'ci-fk-delete-moderation' AND author_uid = 'ci-fk-delete-user'
  ) THEN
    RAISE EXCEPTION 'Historical audit/moderation actor snapshots must survive profile deletion';
  END IF;
  IF (
    SELECT count(*)
      FROM public.error_logs
     WHERE id IN (
       'ci-fk-unmapped-error-log-1',
       'ci-fk-unmapped-error-log-2',
       'ci-fk-unmapped-error-log-3',
       'ci-fk-unmapped-error-log-4'
     )
       AND user_id LIKE 'legacy-unmapped-user-id-%'
  ) <> 4 THEN
    RAISE EXCEPTION 'All four pre-existing unmapped error-log identities must survive 0012 unchanged';
  END IF;
  IF EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conrelid = 'public.error_logs'::regclass
       AND contype = 'f'
  ) THEN
    RAISE EXCEPTION 'error_logs.user_id must not gain an FK until the four legacy identities are reconciled';
  END IF;

  DELETE FROM public.venues WHERE id = 'ci-fk-delete-venue';
  IF EXISTS (SELECT 1 FROM public.leads WHERE id = 'ci-fk-delete-lead') THEN
    RAISE EXCEPTION 'Deleting a venue must cascade venue inquiries';
  END IF;
  IF EXISTS (SELECT 1 FROM public.venue_reviews WHERE id = 'ci-fk-delete-review') THEN
    RAISE EXCEPTION 'Deleting a venue must cascade venue reviews';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE id = 'ci-fk-delete-venue-notification' AND venue_id IS NULL) THEN
    RAISE EXCEPTION 'Deleting a venue must SET NULL notification venue attribution';
  END IF;

  DELETE FROM public.leads WHERE id = 'ci-fk-payment-lead';
  IF NOT EXISTS (SELECT 1 FROM public.bookings WHERE id = 'ci-fk-payment-booking' AND lead_id IS NULL) THEN
    RAISE EXCEPTION 'Deleting a lead must SET NULL bookings.lead_id';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.utr_ledger WHERE utr = 'CI-FK-TEST-UTR' AND lead_id IS NULL) THEN
    RAISE EXCEPTION 'Deleting a lead must SET NULL utr_ledger.lead_id';
  END IF;

  caught_fk := false;
  BEGIN
    DELETE FROM public.bookings WHERE id = 'ci-fk-payment-booking';
  EXCEPTION WHEN restrict_violation OR foreign_key_violation THEN
    caught_fk := true;
  END;
  IF NOT caught_fk OR NOT EXISTS (SELECT 1 FROM public.bookings WHERE id = 'ci-fk-payment-booking') THEN
    RAISE EXCEPTION 'A booking referenced by UTR evidence must not be deleted';
  END IF;

  caught_fk := false;
  BEGIN
    DELETE FROM public.users WHERE id = 'ci-fk-payment-guest';
  EXCEPTION WHEN restrict_violation OR foreign_key_violation THEN
    caught_fk := true;
  END;
  IF NOT caught_fk OR NOT EXISTS (SELECT 1 FROM public.users WHERE id = 'ci-fk-payment-guest') THEN
    RAISE EXCEPTION 'A guest referenced by booking/payment evidence must not be deleted';
  END IF;

  caught_fk := false;
  BEGIN
    DELETE FROM public.venues WHERE id = 'ci-fk-payment-venue';
  EXCEPTION WHEN restrict_violation OR foreign_key_violation THEN
    caught_fk := true;
  END;
  IF NOT caught_fk OR NOT EXISTS (SELECT 1 FROM public.venues WHERE id = 'ci-fk-payment-venue') THEN
    RAISE EXCEPTION 'A venue with a booking must not be physically deleted';
  END IF;

  DELETE FROM public.bookings WHERE id = 'ci-fk-notified-booking';
  IF NOT EXISTS (
    SELECT 1 FROM public.notifications
     WHERE id = 'ci-fk-notified-booking-notification' AND booking_id IS NULL
  ) THEN
    RAISE EXCEPTION 'Deleting a booking must SET NULL notification booking attribution';
  END IF;

  caught_fk := false;
  BEGIN
    INSERT INTO public.notifications
      (id, uid, type, title, message, venue_id)
    VALUES
      ('ci-fk-invalid-notification', 'ci-fk-payment-owner', 'general',
       'Invalid fixture', 'Invalid fixture', 'ci-fk-nonexistent-venue');
  EXCEPTION WHEN foreign_key_violation THEN
    caught_fk := true;
  END;
  IF NOT caught_fk THEN
    RAISE EXCEPTION 'A notification must not reference a nonexistent venue';
  END IF;
END
$fk_delete_behavior$;
