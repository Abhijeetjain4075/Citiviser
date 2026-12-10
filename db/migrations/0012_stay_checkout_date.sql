-- 0012_stay_checkout_date
--
-- Leads are the authoritative pre-booking inquiry record. Before this
-- migration, only bookings carried checkout_date, so a multi-night Stay
-- request lost its requested range before quote and UTR submission.
--
-- Additive, no data rewrite: existing event leads keep checkout_date NULL.
-- New Stay inquiries set checkout_date to the exclusive check-out day.

ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS checkout_date text;

DO $constraint$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conrelid = 'public.leads'::regclass
       AND conname = 'leads_checkout_date_after_event_date'
  ) THEN
    ALTER TABLE public.leads
      ADD CONSTRAINT leads_checkout_date_after_event_date
      CHECK (
        checkout_date IS NULL OR (
          checkout_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
          AND checkout_date > event_date
        )
      ) NOT VALID;
  END IF;
END
$constraint$;

ALTER TABLE public.leads
  VALIDATE CONSTRAINT leads_checkout_date_after_event_date;
