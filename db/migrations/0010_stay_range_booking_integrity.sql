-- 0010_stay_range_booking_integrity.sql
--
-- Stay reservations have a half-open [check-in, check-out) date range.
-- This preserves same-day turnover while preventing overlapping stays even
-- when concurrent inserts bypass application-layer preflight checks.
-- Venue/event reservations retain the existing venue+date+time-slot unique index.
-- This migration is additive and refuses to misclassify active legacy stays.

ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS checkout_date text;

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS listing_type text NOT NULL DEFAULT 'Venue';
ALTER TABLE public.bookings ALTER COLUMN listing_type SET DEFAULT 'Venue';
UPDATE public.bookings SET listing_type = 'Venue' WHERE listing_type IS NULL;
ALTER TABLE public.bookings ALTER COLUMN listing_type SET NOT NULL;

CREATE OR REPLACE FUNCTION public.citiviser_is_valid_iso_date(value text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF value IS NULL OR value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
    RETURN false;
  END IF;
  RETURN to_char(to_date(value, 'YYYY-MM-DD'), 'YYYY-MM-DD') = value;
EXCEPTION WHEN OTHERS THEN
  RETURN false;
END;
$function$;

DO $stay_preflight$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM public.bookings AS b
      JOIN public.venues AS v ON v.id = b.venue_id
     WHERE v.listing_type = 'Stay'
       AND b.status IN ('slot_locked', 'utr_submitted', 'confirmed')
       AND b.deleted_at IS NULL
       AND (
         b.checkout_date IS NULL
         OR NOT public.citiviser_is_valid_iso_date(b.event_date)
         OR NOT public.citiviser_is_valid_iso_date(b.checkout_date)
         OR b.checkout_date <= b.event_date
       )
  ) THEN
    RAISE EXCEPTION '0010 preflight refused: active legacy stay booking has missing or invalid checkout date; reconcile manually before enabling stay-range enforcement';
  END IF;
END
$stay_preflight$;

-- Backfill a durable type on prior bookings. The preflight above protects active
-- legacy stays whose original interval cannot be reconstructed safely.
UPDATE public.bookings AS b
   SET listing_type = CASE WHEN v.listing_type = 'Stay' THEN 'Stay' ELSE 'Venue' END
  FROM public.venues AS v
 WHERE v.id = b.venue_id
   AND b.listing_type IS DISTINCT FROM CASE WHEN v.listing_type = 'Stay' THEN 'Stay' ELSE 'Venue' END;

DO $listing_type_constraint$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.bookings'::regclass
       AND conname = 'bookings_listing_type_check'
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_listing_type_check
      CHECK (listing_type IN ('Venue', 'Stay')) NOT VALID;
  END IF;
END
$listing_type_constraint$;
ALTER TABLE public.bookings VALIDATE CONSTRAINT bookings_listing_type_check;

CREATE INDEX IF NOT EXISTS bookings_stay_overlap_scan_idx
  ON public.bookings (venue_id, event_date, checkout_date)
  WHERE listing_type = 'Stay'
    AND status IN ('slot_locked', 'utr_submitted', 'confirmed')
    AND deleted_at IS NULL;

CREATE OR REPLACE FUNCTION public.citiviser_validate_lead_stay_dates()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $function$
DECLARE
  listing_kind text;
BEGIN
  IF NOT public.citiviser_is_valid_iso_date(NEW.event_date) THEN
    RAISE EXCEPTION 'event_date must be a real ISO YYYY-MM-DD date'
      USING ERRCODE = '23514';
  END IF;

  SELECT v.listing_type INTO listing_kind
    FROM public.venues AS v
   WHERE v.id = NEW.venue_id
     FOR SHARE;

  IF listing_kind IS NULL OR listing_kind NOT IN ('Venue', 'Stay') THEN
    RAISE EXCEPTION 'Lead venue has no supported listing type'
      USING ERRCODE = '23514';
  END IF;

  IF listing_kind = 'Stay' THEN
    IF NOT public.citiviser_is_valid_iso_date(NEW.checkout_date) THEN
      RAISE EXCEPTION 'A stay inquiry requires a real ISO YYYY-MM-DD checkout_date'
        USING ERRCODE = '23514';
    END IF;
    IF NEW.checkout_date <= NEW.event_date THEN
      RAISE EXCEPTION 'checkout_date must be after check-in event_date'
        USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.checkout_date IS NOT NULL THEN
    RAISE EXCEPTION 'checkout_date is only valid for a Stay listing'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS leads_validate_stay_dates ON public.leads;
CREATE TRIGGER leads_validate_stay_dates
  BEFORE INSERT OR UPDATE OF venue_id, event_date, checkout_date
  ON public.leads
  FOR EACH ROW
  EXECUTE FUNCTION public.citiviser_validate_lead_stay_dates();

CREATE OR REPLACE FUNCTION public.citiviser_enforce_booking_stay_overlap()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $function$
DECLARE
  listing_kind text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.venue_id IS DISTINCT FROM OLD.venue_id THEN
      RAISE EXCEPTION 'A booking cannot be reassigned to a different venue'
        USING ERRCODE = '23514';
    END IF;
    listing_kind := OLD.listing_type;
    NEW.listing_type := OLD.listing_type;
  ELSE
    SELECT v.listing_type INTO listing_kind
      FROM public.venues AS v
     WHERE v.id = NEW.venue_id
       FOR SHARE;
    IF listing_kind IS NULL THEN
      RAISE EXCEPTION 'Booking venue has no supported listing type'
        USING ERRCODE = '23514';
    END IF;
    IF listing_kind NOT IN ('Venue', 'Stay') THEN
      RAISE EXCEPTION 'Unsupported listing type for booking'
        USING ERRCODE = '23514';
    END IF;
    NEW.listing_type := listing_kind;
  END IF;

  IF NOT public.citiviser_is_valid_iso_date(NEW.event_date) THEN
    RAISE EXCEPTION 'event_date must be a real ISO YYYY-MM-DD date'
      USING ERRCODE = '23514';
  END IF;

  IF listing_kind = 'Stay' THEN
    IF NOT public.citiviser_is_valid_iso_date(NEW.checkout_date) THEN
      RAISE EXCEPTION 'A stay booking requires a real ISO YYYY-MM-DD checkout_date'
        USING ERRCODE = '23514';
    END IF;
    IF NEW.checkout_date <= NEW.event_date THEN
      RAISE EXCEPTION 'checkout_date must be after check-in event_date'
        USING ERRCODE = '23514';
    END IF;

    -- Advisory transaction lock is the concurrency guard. The venue row lock
    -- in the main UTR path is an additional guard, not the only one.
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.venue_id, 0));

    IF NEW.status IN ('slot_locked', 'utr_submitted', 'confirmed')
       AND NEW.deleted_at IS NULL
       AND EXISTS (
         SELECT 1
           FROM public.bookings AS existing
          WHERE existing.venue_id = NEW.venue_id
            AND existing.id <> NEW.id
            AND existing.listing_type = 'Stay'
            AND existing.status IN ('slot_locked', 'utr_submitted', 'confirmed')
            AND existing.deleted_at IS NULL
            AND existing.event_date::date < NEW.checkout_date::date
            AND COALESCE(existing.checkout_date::date, existing.event_date::date + 1) > NEW.event_date::date
       ) THEN
      RAISE EXCEPTION 'Stay dates overlap an active booking for this venue'
        USING ERRCODE = '23P01';
    END IF;
  ELSIF NEW.checkout_date IS NOT NULL THEN
    RAISE EXCEPTION 'checkout_date is only valid for a Stay booking'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS bookings_enforce_stay_overlap ON public.bookings;
CREATE TRIGGER bookings_enforce_stay_overlap
  BEFORE INSERT OR UPDATE OF venue_id, event_date, checkout_date, status, deleted_at, listing_type
  ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.citiviser_enforce_booking_stay_overlap();

CREATE OR REPLACE FUNCTION public.citiviser_prevent_listing_type_change_with_active_activity()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF NEW.listing_type IS DISTINCT FROM OLD.listing_type
     AND (
       EXISTS (
         SELECT 1 FROM public.bookings AS b
          WHERE b.venue_id = OLD.id
            AND b.status IN ('slot_locked', 'utr_submitted', 'confirmed')
            AND b.deleted_at IS NULL
       )
       OR EXISTS (
         SELECT 1 FROM public.leads AS l
          WHERE l.venue_id = OLD.id
            AND l.status IN ('new', 'pinged', 'quoted', 'pending_utr', 'accepted', 'paid')
            AND l.deleted_at IS NULL
       )
     ) THEN
    RAISE EXCEPTION 'Listing type cannot change while an active inquiry or booking exists'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS venues_prevent_listing_type_change_with_active_bookings ON public.venues;
DROP TRIGGER IF EXISTS venues_prevent_listing_type_change_with_active_activity ON public.venues;
CREATE TRIGGER venues_prevent_listing_type_change_with_active_activity
  BEFORE UPDATE OF listing_type
  ON public.venues
  FOR EACH ROW
  EXECUTE FUNCTION public.citiviser_prevent_listing_type_change_with_active_activity();

SELECT 'Stay range booking integrity installed' AS result;
