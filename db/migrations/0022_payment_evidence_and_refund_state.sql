-- 0022_payment_evidence_and_refund_state.sql
--
-- Separates two facts that the old schema merged:
--
--   * What the host confirmed receiving (payment evidence):
--       only bookings.utr_verified / utr_verified_at, written by the booking
--       host after checking their own bank statement. A guest UTR submission
--       never sets these.
--
--   * What is owed back and what the host says they sent (refund evidence):
--       refund_due_amount / refund_due_reason  — calculated by Citiviser from
--                                                the published policy. Not sent.
--       refund_reported_amount / _at / _note   — the host's report that they
--                                                sent money back. Citiviser does
--                                                not verify it and never claims
--                                                a refund happened.
--
-- `refund_amount` and `refunded_at` are now legacy columns. New code never
-- writes them or the `refunded` status. Existing rows are copied into the new
-- evidence columns without inventing host evidence.
--
-- Also replaces `mcp_cancel_booking` (AI/API guest cancellation) so it writes
-- the refund calculation and refuses to cancel after the event or stay starts.
--
-- Forward-only. This file does not run against production in this task.

-- ── 1. New evidence columns ──────────────────────────────────────────────────
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS refund_due_amount numeric(12, 2);
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS refund_due_reason text;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS refund_due_calculated_at timestamp with time zone;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS refund_reported_amount numeric(12, 2);
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS refund_reported_at timestamp with time zone;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS refund_reported_by_uid text REFERENCES public.users(id) ON DELETE SET NULL;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS refund_reported_note text;
-- The quote's tax statement is part of the price. Copy it onto the booking so
-- "taxes included" is never lost after the inquiry is no longer shown.
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS taxes_included boolean NOT NULL DEFAULT false;

-- ── 2. Copy legacy records without inventing evidence ────────────────────────
-- 2a. Legacy guest/admin cancellations stored a calculated amount in
--     refund_amount. It is a due calculation, not proof of a refund sent.
UPDATE public.bookings
   SET refund_due_amount = refund_amount,
       refund_due_calculated_at = COALESCE(updated_at, now())
 WHERE refund_amount IS NOT NULL
   AND status <> 'refunded'
   AND refund_due_amount IS NULL;

-- 2b. Legacy `refunded` rows were written by an administrator without host
--     evidence. They become a host-less report with an explicit note.
UPDATE public.bookings
   SET refund_due_amount = refund_amount,
       refund_due_reason = 'legacy_admin_record',
       refund_due_calculated_at = COALESCE(updated_at, now()),
       refund_reported_amount = refund_amount,
       refund_reported_at = COALESCE(refunded_at, updated_at, now()),
       refund_reported_note = 'Legacy admin record: host evidence was not recorded.'
 WHERE status = 'refunded'
   AND refund_reported_at IS NULL;

-- ── 3. Constraints ──────────────────────────────────────────────────────────
ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_refund_due_valid;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_refund_due_valid
  CHECK (
    (refund_due_amount IS NULL OR (refund_due_amount >= 0 AND refund_due_amount <= advance_amount))
    AND (refund_due_reason IS NULL OR refund_due_reason IN (
      'guest_cancel_50', 'guest_cancel_25', 'guest_cancel_0', 'guest_cancel_unpaid',
      'host_cancel_full', 'admin_cancel_full', 'admin_cancel_unpaid', 'legacy_admin_record'
    ))
  );

ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_refund_reported_valid;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_refund_reported_valid
  CHECK (
    (refund_reported_amount IS NULL OR (
      refund_reported_at IS NOT NULL
      AND refund_reported_amount >= 0
      AND refund_reported_amount <= advance_amount
    ))
    AND (refund_reported_at IS NULL OR refund_reported_amount IS NOT NULL)
    AND (refund_reported_at IS NULL OR status IN ('cancelled', 'refunded'))
    AND (refund_reported_note IS NULL OR char_length(refund_reported_note) <= 200)
  );

COMMENT ON COLUMN public.bookings.refund_due_amount IS
  'Policy-calculated amount the host is asked to return. Not proof that money was sent.';
COMMENT ON COLUMN public.bookings.refund_reported_amount IS
  'Amount the host reported sending back, off-platform. Citiviser does not verify it.';
COMMENT ON COLUMN public.bookings.refund_reported_note IS
  'Short host note, at most 200 characters. Application code refuses emails, UPI IDs, links, long digit runs, IFSC codes, PINs and document numbers (lib/refundNote.ts).';
COMMENT ON COLUMN public.bookings.refund_amount IS
  'DEPRECATED (0022). Use refund_due_amount for policy calculation and refund_reported_amount for the host report.';
COMMENT ON COLUMN public.bookings.utr_verified IS
  'True only after the booking host confirmed the bank credit. Never set by guest submission or AI.';
COMMENT ON COLUMN public.bookings.taxes_included IS
  'Snapshot of the host quote: true only when the host said taxes are included.';

CREATE INDEX IF NOT EXISTS bookings_refund_reported_idx
  ON public.bookings (owner_uid, refund_reported_at)
  WHERE refund_reported_at IS NOT NULL;

-- ── 4. AI/API guest cancellation: truthful due amount and a cutoff ──────────
CREATE OR REPLACE FUNCTION public.mcp_cancel_booking(
  p_actor_uid text,
  p_actor_email text,
  p_booking_id text,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_booking public.bookings%ROWTYPE;
  v_reason text := left(COALESCE(NULLIF(btrim(COALESCE(p_reason, '')), ''), 'Cancelled by guest'), 300);
  v_payment_verified boolean;
  v_refund_due numeric(12,2) := 0;
  v_refund_reason text := 'guest_cancel_unpaid';
  v_start_ts timestamptz;
  v_hours numeric;
  v_now timestamptz := now();
BEGIN
  IF p_actor_uid IS NULL OR p_actor_uid = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Sign in to Citiviser to cancel a booking.');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.users u
     WHERE u.id = p_actor_uid AND u.supabase_uid = p_actor_uid AND u.deleted_at IS NULL
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Your Citiviser profile is not securely linked yet.');
  END IF;
  IF p_booking_id IS NULL OR p_booking_id = '' OR char_length(p_booking_id) > 120 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'A valid booking is required.');
  END IF;

  SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Booking not found.');
  END IF;
  IF v_booking.guest_uid <> p_actor_uid THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Unauthorised action.');
  END IF;
  IF v_booking.deleted_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Booking not found.');
  END IF;
  IF v_booking.status IN ('completed'::public.booking_status, 'cancelled'::public.booking_status, 'refunded'::public.booking_status) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Cannot cancel a booking in this state.');
  END IF;

  -- The event or stay starts at 00:00 India time for a stay (checkout_date
  -- present) and at the recorded time, or 23:59 India time, for an event.
  BEGIN
    IF v_booking.checkout_date IS NOT NULL THEN
      v_start_ts := (v_booking.event_date::date)::timestamp AT TIME ZONE 'Asia/Kolkata';
    ELSE
      v_start_ts := (
        (v_booking.event_date::date)
        + CASE
            WHEN v_booking.time_slot ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
              THEN v_booking.time_slot::time
            ELSE time '23:59'
          END
      ) AT TIME ZONE 'Asia/Kolkata';
    END IF;
  EXCEPTION WHEN others THEN
    RETURN jsonb_build_object('ok', false, 'error', 'The event date could not be validated. Contact support before cancelling this booking.');
  END;
  IF v_start_ts IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'The event date could not be validated. Contact support before cancelling this booking.');
  END IF;
  IF v_now >= v_start_ts THEN
    RETURN jsonb_build_object('ok', false, 'error', 'The event or stay has already started. Contact the host, or Citiviser support for a dispute.');
  END IF;

  v_payment_verified := (v_booking.utr_verified IS TRUE);
  IF v_payment_verified THEN
    v_hours := extract(epoch FROM (v_start_ts - v_now)) / 3600.0;
    IF v_hours >= 72 THEN
      v_refund_due := round(v_booking.advance_amount * 0.50, 0)::numeric(12,2);
      v_refund_reason := 'guest_cancel_50';
    ELSIF v_hours >= 24 THEN
      v_refund_due := round(v_booking.advance_amount * 0.25, 0)::numeric(12,2);
      v_refund_reason := 'guest_cancel_25';
    ELSE
      v_refund_due := 0;
      v_refund_reason := 'guest_cancel_0';
    END IF;
  END IF;

  UPDATE public.bookings
     SET status = 'cancelled'::public.booking_status,
         cancelled_by = 'guest',
         utr_rejected_reason = v_reason,
         refund_due_amount = v_refund_due,
         refund_due_reason = v_refund_reason,
         refund_due_calculated_at = v_now,
         updated_at = v_now
   WHERE id = p_booking_id;

  IF v_booking.utr IS NOT NULL THEN
    UPDATE public.utr_ledger
       SET status = 'rejected', updated_at = v_now
     WHERE utr = v_booking.utr AND status = 'held';
  END IF;

  IF v_booking.lead_id IS NOT NULL THEN
    UPDATE public.leads
       SET status = 'rejected'::public.lead_status, updated_at = v_now
     WHERE id = v_booking.lead_id;
  END IF;

  INSERT INTO public.audit_log (
    id, actor_uid, actor_email, action, target_type, target_id, metadata
  ) VALUES (
    'audit_' || replace(gen_random_uuid()::text, '-', ''),
    p_actor_uid, NULLIF(lower(btrim(COALESCE(p_actor_email, ''))), ''),
    'booking.cancel', 'booking', p_booking_id,
    jsonb_build_object(
      'reason', v_reason,
      'paymentVerified', v_payment_verified,
      'refundDueAmount', v_refund_due,
      'refundDueReason', v_refund_reason,
      'refundReported', false,
      'source', 'mcp'
    )
  );

  INSERT INTO public.notifications (id, uid, type, title, message, link, venue_id, booking_id, read)
  VALUES
    (
      'notif_' || replace(gen_random_uuid()::text, '-', ''),
      v_booking.owner_uid, 'booking_cancelled'::public.notification_type,
      'Booking cancelled',
      format('%s cancelled their booking at %s.', v_booking.guest_name, v_booking.venue_name),
      '/host/bookings', v_booking.venue_id, v_booking.id, false
    ),
    (
      'notif_' || replace(gen_random_uuid()::text, '-', ''),
      v_booking.guest_uid, 'booking_cancelled'::public.notification_type,
      'Booking cancelled',
      format('Your booking at %s was cancelled. The host has not reported sending any refund. Citiviser does not send or verify refunds.', v_booking.venue_name),
      '/guest', v_booking.venue_id, v_booking.id, false
    );

  RETURN jsonb_build_object(
    'ok', true,
    'bookingId', p_booking_id,
    'status', 'cancelled',
    'refundDueINR', v_refund_due,
    'refundDueReason', v_refund_reason,
    'refundReported', false,
    'paymentVerified', v_payment_verified,
    'note', 'The amount shown is a policy calculation of what the host owes. Citiviser has not sent or verified any refund. The host must report any refund they send.'
  );
END;
$function$;
