-- 0020_booking_lifecycle_completion.sql
--
-- Completes the booking lifecycle that 0019 made race-safe:
--
-- 1. Cancellation provenance. `cancelled_by` records which actor cancelled a
--    booking (host, guest, administrator or the expiry sweep). The host-reject
--    retry check can no longer be spoofed by a guest cancellation whose free
--    text happens to start with the host marker.
-- 2. Guest cancellation idempotency. A client-generated key is stored on the
--    booking; a retry with the same key returns the original result instead of
--    failing after the first call committed.
-- 3. Refund bookkeeping. `refund_amount` and `refunded_at` make the off-platform
--    refund an explicit, auditable fact instead of a state name with no writer.
-- 4. Completion timestamp. `completed_at` is required when the status is
--    `completed`, so the state cannot be set without a time.
-- 5. Inquiry idempotency. `leads.idempotency_key` plus a unique index stops a
--    double-submitted network retry from creating two inquiries.
-- 6. A partial index for the verification-timeout sweep.
--
-- Forward-only. This file does not run against production in this task.
-- Constraint additions are drop-then-add so the migration can be replayed.

-- ── 1. Booking lifecycle columns ─────────────────────────────────────────────
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS cancelled_by text;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS cancel_idempotency_key text;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS refund_amount numeric(12, 2);
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS refunded_at timestamp with time zone;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS completed_at timestamp with time zone;

-- Best-effort provenance for rows cancelled before this migration. Ambiguous
-- rows stay NULL: an unknown actor is better than a guessed one.
UPDATE public.bookings
   SET cancelled_by = 'host'
 WHERE status = 'cancelled'
   AND cancelled_by IS NULL
   AND utr_rejected_reason LIKE 'Host rejected: %';

ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_cancelled_by_valid;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_cancelled_by_valid
  CHECK (cancelled_by IS NULL OR cancelled_by IN ('host', 'guest', 'admin', 'system'));

ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_cancel_idempotency_key_format;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_cancel_idempotency_key_format
  CHECK (
    cancel_idempotency_key IS NULL
    OR (
      cancel_idempotency_key = btrim(cancel_idempotency_key)
      AND char_length(cancel_idempotency_key) BETWEEN 8 AND 100
    )
  );

ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_refund_amount_valid;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_refund_amount_valid
  CHECK (refund_amount IS NULL OR refund_amount >= 0);

-- A terminal money state must carry the fact that proves it.
ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_completed_at_required;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_completed_at_required
  CHECK (status <> 'completed' OR completed_at IS NOT NULL);

ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_refunded_at_required;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_refunded_at_required
  CHECK (
    status <> 'refunded'
    OR (refunded_at IS NOT NULL AND refund_amount IS NOT NULL)
  );

-- ── 2. Inquiry idempotency ──────────────────────────────────────────────────
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS idempotency_key text;

CREATE UNIQUE INDEX IF NOT EXISTS leads_idempotency_key_unique
  ON public.leads (idempotency_key)
  WHERE idempotency_key IS NOT NULL;

ALTER TABLE public.leads DROP CONSTRAINT IF EXISTS leads_idempotency_key_format;
ALTER TABLE public.leads ADD CONSTRAINT leads_idempotency_key_format
  CHECK (
    idempotency_key IS NULL
    OR (
      idempotency_key = btrim(idempotency_key)
      AND char_length(idempotency_key) BETWEEN 8 AND 100
    )
  );

-- ── 3. Verification-timeout sweep support ───────────────────────────────────
CREATE INDEX IF NOT EXISTS bookings_unverified_sweep_idx
  ON public.bookings (utr_submitted_at)
  WHERE status = 'utr_submitted'
    AND deleted_at IS NULL;

COMMENT ON COLUMN public.bookings.cancelled_by IS
  'Actor that cancelled the booking: host, guest, admin or system (expiry sweep).';
COMMENT ON COLUMN public.bookings.cancel_idempotency_key IS
  'Guest-supplied key; a retry with the same key returns the original result.';
COMMENT ON COLUMN public.bookings.refund_amount IS
  'Off-platform refund amount recorded by an administrator. Citiviser does not move the money.';
COMMENT ON COLUMN public.leads.idempotency_key IS
  'Client-supplied inquiry key; a retry returns the original inquiry.';
