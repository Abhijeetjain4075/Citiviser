-- 0019_booking_retry_and_utr_normalization.sql
--
-- Close the gap between the booking action's business rule and the database
-- invariant, and make bank-reference replay protection case/space safe.
--
-- 1. The application treats one venue + one event date as one active booking.
--    The old unique index also included time_slot, so a different slot could
--    bypass the app and create a second active booking for the same date.
-- 2. One lead can have at most one active booking. A retry must find the
--    original booking, never create a sibling.
-- 3. UTRs are case-insensitive and must be stored without surrounding spaces.
--    The ledger primary key only protects values that were already canonical.
--    A trigger normalizes every write; the preflight refuses to start if two
--    existing rows collapse to the same canonical value.
--
-- This is a forward-only migration. It does not run against production in this
-- task. Apply it only after the preflight queries below return no rows.

-- ── 1. Refuse to collapse existing duplicates silently ──────────────────────
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM public.utr_ledger
     GROUP BY upper(btrim(utr))
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION
      '0019 preflight: utr_ledger contains values that differ only by case or surrounding spaces';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.bookings
     WHERE status IN ('slot_locked', 'utr_submitted', 'confirmed')
       AND deleted_at IS NULL
     GROUP BY venue_id, event_date
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION
      '0019 preflight: more than one active booking exists for the same venue and event date';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.bookings
     WHERE lead_id IS NOT NULL
       AND status IN ('slot_locked', 'utr_submitted', 'confirmed')
       AND deleted_at IS NULL
     GROUP BY lead_id
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION
      '0019 preflight: more than one active booking exists for the same lead';
  END IF;
END
$$;

-- ── 2. Normalize existing bank references ───────────────────────────────────
UPDATE public.utr_ledger
   SET utr = upper(btrim(utr))
 WHERE utr <> upper(btrim(utr));

UPDATE public.bookings
   SET utr = upper(btrim(utr))
 WHERE utr IS NOT NULL
   AND utr <> upper(btrim(utr));

-- ── 3. Normalize every future write, including direct SQL ───────────────────
CREATE OR REPLACE FUNCTION public.citiviser_normalize_utr()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.utr IS NOT NULL THEN
    NEW.utr := upper(btrim(NEW.utr));
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS utr_ledger_normalize_utr ON public.utr_ledger;
CREATE TRIGGER utr_ledger_normalize_utr
  BEFORE INSERT OR UPDATE OF utr ON public.utr_ledger
  FOR EACH ROW
  EXECUTE FUNCTION public.citiviser_normalize_utr();

DROP TRIGGER IF EXISTS bookings_normalize_utr ON public.bookings;
CREATE TRIGGER bookings_normalize_utr
  BEFORE INSERT OR UPDATE OF utr ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.citiviser_normalize_utr();

ALTER TABLE public.utr_ledger
  DROP CONSTRAINT IF EXISTS utr_ledger_canonical_utr_check;
ALTER TABLE public.utr_ledger
  ADD CONSTRAINT utr_ledger_canonical_utr_check
  CHECK (utr = upper(btrim(utr)));

ALTER TABLE public.bookings
  DROP CONSTRAINT IF EXISTS bookings_canonical_utr_check;
ALTER TABLE public.bookings
  ADD CONSTRAINT bookings_canonical_utr_check
  CHECK (utr IS NULL OR utr = upper(btrim(utr)));

-- ── 4. One active booking per venue + date ──────────────────────────────────
DROP INDEX IF EXISTS public.bookings_active_slot_unique;

CREATE UNIQUE INDEX IF NOT EXISTS bookings_active_date_unique
  ON public.bookings (venue_id, event_date)
  WHERE status IN ('slot_locked', 'utr_submitted', 'confirmed')
    AND deleted_at IS NULL;

-- ── 5. One active booking per lead ──────────────────────────────────────────
CREATE UNIQUE INDEX IF NOT EXISTS bookings_active_lead_unique
  ON public.bookings (lead_id)
  WHERE lead_id IS NOT NULL
    AND status IN ('slot_locked', 'utr_submitted', 'confirmed')
    AND deleted_at IS NULL;

COMMENT ON INDEX public.bookings_active_date_unique IS
  'One active booking per venue and event date; time_slot is not a capacity unit.';
COMMENT ON INDEX public.bookings_active_lead_unique IS
  'One active booking per inquiry; retries must resolve to the original row.';
