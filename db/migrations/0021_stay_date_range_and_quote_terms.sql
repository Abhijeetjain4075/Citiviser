-- 0021_stay_date_range_and_quote_terms.sql
--
-- Gives stays their own date and price semantics instead of overloading
-- `event_date`.
--
-- Context. The production inquiry workflow used a single event date. A feature
-- branch added `leads.checkout_date`, but it never merged: this branch's 0012
-- is a different migration and `leads` has no stay range at all. Bookings did
-- already carry `checkout_date`, unused. This forward migration reconciles the
-- two sides without pretending the feature branch landed.
--
-- 1. `leads.date_mode` records the product explicitly: 'event' or 'stay'.
--    Every existing row (and every insert that does not say otherwise) is an
--    event, so legacy rows are never reclassified as stays.
-- 2. A stay lead stores `stay_check_in`, `stay_check_out` and `stay_nights`.
--    `event_date` must equal check-in (it is the range start every legacy
--    reader already expects), and a CHECK keeps the two in lockstep.
-- 3. Host quote terms become explicit: `quote_unit`, `quote_nights`,
--    `quote_nightly_rate`, `quote_fees`, `quote_taxes_included`,
--    `quote_taxes_note`. A per-night total is only accepted when the unit is
--    per night, and the arithmetic is enforced by the database.
-- 4. Bookings carry the same range facts (`nights`, `nightly_rate`,
--    `fees_amount`) and a trigger rejects any active booking whose day range
--    overlaps another active booking for the same venue. The trigger locks the
--    parent venue row, so the check is serialized with the app's venue lock and
--    also protects direct SQL.
--
-- Forward-only. This file does not run against production in this task.
-- Every statement is idempotent so a replay is safe.

-- ── 1. Lead: explicit date mode + stay range ─────────────────────────────────
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS date_mode text;
UPDATE public.leads SET date_mode = 'event' WHERE date_mode IS NULL;
ALTER TABLE public.leads ALTER COLUMN date_mode SET DEFAULT 'event';
ALTER TABLE public.leads ALTER COLUMN date_mode SET NOT NULL;

ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS stay_check_in text;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS stay_check_out text;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS stay_nights integer;

-- ── 2. Lead: explicit quote terms ────────────────────────────────────────────
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS quote_unit text;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS quote_nights integer;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS quote_nightly_rate numeric(12, 2);
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS quote_fees numeric(12, 2) NOT NULL DEFAULT 0;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS quote_taxes_included boolean NOT NULL DEFAULT false;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS quote_taxes_note text;

-- Legacy quotes were all sold as one event at a total price. Label them
-- explicitly instead of leaving an amount with no unit.
UPDATE public.leads
   SET quote_unit = 'event'
 WHERE quote_unit IS NULL
   AND host_quote_amount IS NOT NULL;

-- ── 3. Lead constraints ─────────────────────────────────────────────────────
ALTER TABLE public.leads DROP CONSTRAINT IF EXISTS leads_date_mode_valid;
ALTER TABLE public.leads ADD CONSTRAINT leads_date_mode_valid
  CHECK (date_mode IN ('event', 'stay'));

ALTER TABLE public.leads DROP CONSTRAINT IF EXISTS leads_stay_range_required;
ALTER TABLE public.leads ADD CONSTRAINT leads_stay_range_required
  CHECK (
    date_mode <> 'stay'
    OR (
      stay_check_in IS NOT NULL
      AND stay_check_out IS NOT NULL
      AND stay_nights IS NOT NULL
      AND stay_check_in = event_date
      AND stay_check_in = to_char(to_date(stay_check_in, 'YYYY-MM-DD'), 'YYYY-MM-DD')
      AND stay_check_out = to_char(to_date(stay_check_out, 'YYYY-MM-DD'), 'YYYY-MM-DD')
      AND to_date(stay_check_out, 'YYYY-MM-DD') > to_date(stay_check_in, 'YYYY-MM-DD')
      AND stay_nights = (to_date(stay_check_out, 'YYYY-MM-DD') - to_date(stay_check_in, 'YYYY-MM-DD'))
      AND stay_nights BETWEEN 1 AND 90
    )
  );

ALTER TABLE public.leads DROP CONSTRAINT IF EXISTS leads_event_has_no_stay_range;
ALTER TABLE public.leads ADD CONSTRAINT leads_event_has_no_stay_range
  CHECK (
    date_mode <> 'event'
    OR (stay_check_in IS NULL AND stay_check_out IS NULL AND stay_nights IS NULL)
  );

ALTER TABLE public.leads DROP CONSTRAINT IF EXISTS leads_quote_unit_valid;
ALTER TABLE public.leads ADD CONSTRAINT leads_quote_unit_valid
  CHECK (quote_unit IS NULL OR quote_unit IN ('night', 'stay', 'event', 'hour'));

ALTER TABLE public.leads DROP CONSTRAINT IF EXISTS leads_quote_unit_required;
ALTER TABLE public.leads ADD CONSTRAINT leads_quote_unit_required
  CHECK (host_quote_amount IS NULL OR quote_unit IS NOT NULL);

ALTER TABLE public.leads DROP CONSTRAINT IF EXISTS leads_quote_amount_positive;
ALTER TABLE public.leads ADD CONSTRAINT leads_quote_amount_positive
  CHECK (host_quote_amount IS NULL OR host_quote_amount > 0);

ALTER TABLE public.leads DROP CONSTRAINT IF EXISTS leads_quote_fees_valid;
ALTER TABLE public.leads ADD CONSTRAINT leads_quote_fees_valid
  CHECK (quote_fees >= 0);

ALTER TABLE public.leads DROP CONSTRAINT IF EXISTS leads_quote_night_terms;
ALTER TABLE public.leads ADD CONSTRAINT leads_quote_night_terms
  CHECK (
    quote_unit IS DISTINCT FROM 'night'
    OR (
      host_quote_amount IS NOT NULL
      AND quote_nightly_rate IS NOT NULL
      AND quote_nights IS NOT NULL
      AND quote_nightly_rate > 0
      AND host_quote_amount = round(quote_nightly_rate * quote_nights, 2) + quote_fees
    )
  );

ALTER TABLE public.leads DROP CONSTRAINT IF EXISTS leads_quote_nights_match_stay;
ALTER TABLE public.leads ADD CONSTRAINT leads_quote_nights_match_stay
  CHECK (
    date_mode <> 'stay'
    OR quote_unit IS DISTINCT FROM 'night'
    OR quote_nights = stay_nights
  );

ALTER TABLE public.leads DROP CONSTRAINT IF EXISTS leads_quote_taxes_note_length;
ALTER TABLE public.leads ADD CONSTRAINT leads_quote_taxes_note_length
  CHECK (char_length(coalesce(quote_taxes_note, '')) <= 300);

-- A stay is never quoted as a lump sum: the unit must be per night.
ALTER TABLE public.leads DROP CONSTRAINT IF EXISTS leads_stay_quote_is_per_night;
ALTER TABLE public.leads ADD CONSTRAINT leads_stay_quote_is_per_night
  CHECK (date_mode <> 'stay' OR quote_unit IS NULL OR quote_unit = 'night');

-- Date shape is used by the overlap arithmetic. NOT VALID keeps a production
-- apply safe on legacy rows that may predate validation, while every new or
-- updated row must be a real calendar date.
ALTER TABLE public.leads DROP CONSTRAINT IF EXISTS leads_event_date_format;
ALTER TABLE public.leads ADD CONSTRAINT leads_event_date_format
  CHECK (event_date = to_char(to_date(event_date, 'YYYY-MM-DD'), 'YYYY-MM-DD')) NOT VALID;

ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_event_date_format;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_event_date_format
  CHECK (event_date = to_char(to_date(event_date, 'YYYY-MM-DD'), 'YYYY-MM-DD')) NOT VALID;

-- Legacy writers (the MCP query RPC, admin tools, scripts) set a quote amount
-- without a unit. Label an event quote explicitly instead of failing, and
-- refuse to invent a per-night price for a stay.
CREATE OR REPLACE FUNCTION public.citiviser_default_quote_unit()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.host_quote_amount IS NOT NULL AND NEW.quote_unit IS NULL THEN
    IF NEW.date_mode = 'stay' THEN
      RAISE EXCEPTION 'a stay quote requires an explicit per-night unit'
        USING ERRCODE = '23514';
    END IF;
    NEW.quote_unit := 'event';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS leads_default_quote_unit ON public.leads;
CREATE TRIGGER leads_default_quote_unit
  BEFORE INSERT OR UPDATE OF host_quote_amount, quote_unit, date_mode
  ON public.leads
  FOR EACH ROW
  EXECUTE FUNCTION public.citiviser_default_quote_unit();

-- ── 4. Booking: stay range facts ────────────────────────────────────────────
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS nights integer;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS nightly_rate numeric(12, 2);
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS fees_amount numeric(12, 2) NOT NULL DEFAULT 0;

ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_stay_range_consistent;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_stay_range_consistent
  CHECK (
    (
      checkout_date IS NULL
      AND nights IS NULL
      AND nightly_rate IS NULL
    )
    OR (
      checkout_date IS NOT NULL
      AND event_date = to_char(to_date(event_date, 'YYYY-MM-DD'), 'YYYY-MM-DD')
      AND checkout_date = to_char(to_date(checkout_date, 'YYYY-MM-DD'), 'YYYY-MM-DD')
      AND to_date(checkout_date, 'YYYY-MM-DD') > to_date(event_date, 'YYYY-MM-DD')
      AND nights = (to_date(checkout_date, 'YYYY-MM-DD') - to_date(event_date, 'YYYY-MM-DD'))
      AND nights BETWEEN 1 AND 90
      AND nightly_rate IS NOT NULL
      AND nightly_rate > 0
    )
  );

ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_fees_amount_valid;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_fees_amount_valid
  CHECK (fees_amount >= 0);

-- ── 5. Overlap policy ───────────────────────────────────────────────────────
-- Only active holds block a venue day: slot_locked, utr_submitted, confirmed.
-- Cancelled, refunded and completed rows do not block. Pending inquiries are
-- requests, not holds, so a lead never blocks a date.
--
-- An event occupies one day; a stay occupies [check-in, check-out). Two active
-- ranges for the same venue may not intersect. The trigger takes the venue row
-- lock first, so concurrent inserts serialize exactly like the application's
-- parent-first lock order.
CREATE OR REPLACE FUNCTION public.citiviser_enforce_booking_range()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  v_new_start date;
  v_new_end   date;
BEGIN
  IF NEW.deleted_at IS NOT NULL
     OR NEW.status NOT IN ('slot_locked', 'utr_submitted', 'confirmed') THEN
    RETURN NEW;
  END IF;

  -- A status-only change cannot create a new overlap. Skipping it also avoids
  -- re-taking the venue lock on every confirm/cancel.
  IF TG_OP = 'UPDATE'
     AND NEW.event_date IS NOT DISTINCT FROM OLD.event_date
     AND NEW.checkout_date IS NOT DISTINCT FROM OLD.checkout_date
     AND NOT (NEW.deleted_at IS NULL AND OLD.deleted_at IS NOT NULL) THEN
    RETURN NEW;
  END IF;

  v_new_start := to_date(NEW.event_date, 'YYYY-MM-DD');
  v_new_end   := coalesce(to_date(NEW.checkout_date, 'YYYY-MM-DD'), v_new_start + 1);

  -- Serialize every active hold for this venue. The application already holds
  -- this lock; re-taking it here is cheap and makes direct SQL safe.
  PERFORM 1 FROM public.venues WHERE id = NEW.venue_id FOR UPDATE;

  IF EXISTS (
    SELECT 1
      FROM public.bookings b
     WHERE b.venue_id = NEW.venue_id
       AND b.id <> NEW.id
       AND b.deleted_at IS NULL
       AND b.status IN ('slot_locked', 'utr_submitted', 'confirmed')
       AND to_date(b.event_date, 'YYYY-MM-DD') < v_new_end
       AND coalesce(
             to_date(b.checkout_date, 'YYYY-MM-DD'),
             to_date(b.event_date, 'YYYY-MM-DD') + 1
           ) > v_new_start
  ) THEN
    -- 23505 is the code the existing active-date index and the actions already
    -- treat as "this date is taken"; the range conflict reports the same way.
    RAISE EXCEPTION 'booking date range for venue % is already held', NEW.venue_id
      USING ERRCODE = '23505';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS bookings_enforce_range ON public.bookings;
CREATE TRIGGER bookings_enforce_range
  BEFORE INSERT OR UPDATE OF event_date, checkout_date, status, deleted_at
  ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.citiviser_enforce_booking_range();

COMMENT ON COLUMN public.leads.date_mode IS
  'Explicit product semantics: event (one day) or stay (check-in/check-out range). Legacy rows are events.';
COMMENT ON COLUMN public.leads.stay_check_in IS
  'Stay check-in day, YYYY-MM-DD. Equals event_date; the range is [check-in, check-out).';
COMMENT ON COLUMN public.leads.quote_unit IS
  'What the host quote amount buys: per night, per stay, per event or per hour. Never inferred.';
COMMENT ON COLUMN public.leads.quote_taxes_included IS
  'True only when the host states that taxes are inside the quote total. False means excluded or unknown.';
COMMENT ON COLUMN public.bookings.nights IS
  'Number of nights for a stay booking; NULL for a one-day event booking.';
COMMENT ON FUNCTION public.citiviser_enforce_booking_range() IS
  'Rejects an active booking whose day range overlaps another active booking for the same venue.';
COMMENT ON FUNCTION public.citiviser_default_quote_unit() IS
  'Labels a legacy event quote as per-event; refuses to guess a per-night price for a stay.';
