BEGIN;

DO $behavior$
BEGIN
  BEGIN
    DELETE FROM public.users WHERE id = 'u1';
    RAISE EXCEPTION 'Expected booking owner RESTRICT to reject user deletion';
  EXCEPTION WHEN restrict_violation OR foreign_key_violation THEN
    NULL;
  END;

  BEGIN
    DELETE FROM public.bookings WHERE id = 'b1';
    RAISE EXCEPTION 'Expected UTR ledger RESTRICT to reject booking deletion';
  EXCEPTION WHEN restrict_violation OR foreign_key_violation THEN
    NULL;
  END;

  BEGIN
    DELETE FROM public.venues WHERE id = 'v1';
    RAISE EXCEPTION 'Expected booking venue RESTRICT to reject venue deletion';
  EXCEPTION WHEN restrict_violation OR foreign_key_violation THEN
    NULL;
  END;

  DELETE FROM public.users WHERE id = 'u3';

  IF EXISTS (SELECT 1 FROM public.venues WHERE id = 'v2' AND owner_uid IS NOT NULL) THEN
    RAISE EXCEPTION 'Venue owner_uid was not set NULL';
  END IF;
  IF EXISTS (SELECT 1 FROM public.leads WHERE id = 'l2' AND (owner_uid IS NOT NULL OR guest_uid IS NOT NULL)) THEN
    RAISE EXCEPTION 'Lead owner/guest references were not set NULL';
  END IF;
  IF EXISTS (SELECT 1 FROM public.venue_reviews WHERE id = 'r2' AND author_uid IS NOT NULL) THEN
    RAISE EXCEPTION 'Review author_uid was not set NULL';
  END IF;
  IF EXISTS (SELECT 1 FROM public.blogs WHERE id = 'p2' AND (verified_by IS NOT NULL OR author_uid IS NOT NULL)) THEN
    RAISE EXCEPTION 'Blog attribution references were not set NULL';
  END IF;
  IF EXISTS (SELECT 1 FROM public.notifications WHERE id = 'n4') THEN
    RAISE EXCEPTION 'User notification did not cascade on user deletion';
  END IF;

  DELETE FROM public.bookings WHERE id = 'b3';
  IF EXISTS (SELECT 1 FROM public.notifications WHERE id = 'n3' AND booking_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Notification booking_id was not set NULL';
  END IF;

  DELETE FROM public.leads WHERE id = 'l2';
  IF EXISTS (SELECT 1 FROM public.bookings WHERE id = 'b2' AND lead_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Booking lead_id was not set NULL';
  END IF;
  IF EXISTS (SELECT 1 FROM public.utr_ledger WHERE utr = 'utr-two' AND lead_id IS NOT NULL) THEN
    RAISE EXCEPTION 'UTR lead_id was not set NULL';
  END IF;

  DELETE FROM public.venues WHERE id = 'v2';
  IF EXISTS (SELECT 1 FROM public.leads WHERE id = 'l3') THEN
    RAISE EXCEPTION 'Venue lead was not cascaded';
  END IF;
  IF EXISTS (SELECT 1 FROM public.venue_reviews WHERE id = 'r3') THEN
    RAISE EXCEPTION 'Venue review was not cascaded';
  END IF;
  IF EXISTS (SELECT 1 FROM public.notifications WHERE id = 'n2' AND venue_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Notification venue_id was not set NULL';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.error_logs WHERE id = 'e1' AND user_id = 'legacy-user-not-present') THEN
    RAISE EXCEPTION 'Legacy error log snapshot was unexpectedly modified';
  END IF;
END
$behavior$;

ROLLBACK;
