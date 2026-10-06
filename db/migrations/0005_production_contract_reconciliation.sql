-- 0005_production_contract_reconciliation
-- Reconcile zero-row operational tables and additive columns with the current Drizzle contract.
-- Destructive shape replacement is guarded and aborts if legacy operational rows exist.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.pipeline_saves LIMIT 1) THEN
    RAISE EXCEPTION 'pipeline_saves is non-empty; refusing automatic shape replacement';
  END IF;
  IF EXISTS (SELECT 1 FROM public.pipeline_runs LIMIT 1) THEN
    RAISE EXCEPTION 'pipeline_runs is non-empty; refusing automatic shape replacement';
  END IF;
  IF EXISTS (SELECT 1 FROM public.rate_limits LIMIT 1) THEN
    RAISE EXCEPTION 'rate_limits is non-empty; refusing automatic shape replacement';
  END IF;
END $$;

ALTER TABLE public.users ADD COLUMN IF NOT EXISTS preferences jsonb;

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS checkout_date text,
  ADD COLUMN IF NOT EXISTS guest_id_document_url text,
  ADD COLUMN IF NOT EXISTS utr_rejected_reason text;

ALTER TABLE public.utr_ledger
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'held',
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DROP TABLE IF EXISTS public.rate_limits;
CREATE TABLE public.rate_limits (
  key text PRIMARY KEY,
  count integer NOT NULL DEFAULT 0,
  reset_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

DROP TABLE IF EXISTS public.pipeline_saves;
CREATE TABLE public.pipeline_saves (
  key text PRIMARY KEY,
  name text,
  city text,
  phone text,
  saved_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX pipeline_saves_expires_idx ON public.pipeline_saves (expires_at);
ALTER TABLE public.pipeline_saves ENABLE ROW LEVEL SECURITY;

DROP TABLE IF EXISTS public.pipeline_runs;
CREATE TABLE public.pipeline_runs (
  id text PRIMARY KEY,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  leads_found integer NOT NULL DEFAULT 0,
  leads_saved integer NOT NULL DEFAULT 0,
  errors integer NOT NULL DEFAULT 0,
  notes text
);
ALTER TABLE public.pipeline_runs ENABLE ROW LEVEL SECURITY;
