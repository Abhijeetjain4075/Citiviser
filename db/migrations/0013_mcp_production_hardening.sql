-- 0013_mcp_production_hardening.sql
--
-- Production-schema-safe corrections for the MCP guest/host workflow RPCs
-- created in 0012_mcp_rate_limit_and_actions.sql.
--
-- Why this exists:
--   * Production stores public.leads.host_quote_amount and
--     public.bookings.advance_amount/total_amount/balance_amount as TEXT,
--     while the source migration history defines them as numeric. The 0012
--     bodies used numeric operators directly on those columns. Cast them
--     explicitly through text so the functions work on both shapes.
--   * mcp_create_inquiry must enforce the same published + admin-verified +
--     active-host listing gate that the MCP tool description and search_venue
--     read paths already enforce.
--   * Every function stays SECURITY INVOKER with an empty search_path and is
--     executable only by service_role. No actor identity is accepted from a
--     tool argument; p_actor_uid comes only from the verified token crosswalk.

-- ── 1. Guest: create an inquiry (verified-listing gate) ─────────────────────
CREATE OR REPLACE FUNCTION public.mcp_create_inquiry(
  p_actor_uid text,
  p_actor_email text,
  p_venue_id text,
  p_guest_name text,
  p_guest_phone text,
  p_event_date text,
  p_guest_count integer,
  p_event_type text,
  p_message text
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_venue public.venues%ROWTYPE;
  v_owner public.users%ROWTYPE;
  v_lead_id text;
  v_event_date date;
  v_today date;
BEGIN
  IF p_actor_uid IS NULL OR p_actor_uid = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Sign in to Citiviser to create an inquiry.');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.users u
     WHERE u.id = p_actor_uid AND u.supabase_uid = p_actor_uid AND u.deleted_at IS NULL
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Your Citiviser profile is not securely linked yet.');
  END IF;
  IF p_venue_id IS NULL OR p_venue_id = '' OR char_length(p_venue_id) > 120 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'A valid listing is required.');
  END IF;
  IF p_guest_name IS NULL OR char_length(btrim(p_guest_name)) < 2 OR char_length(btrim(p_guest_name)) > 80 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Enter a guest name between 2 and 80 characters.');
  END IF;
  IF p_guest_phone IS NULL OR p_guest_phone !~ '^[6-9][0-9]{9}$' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Enter a valid 10-digit Indian mobile number.');
  END IF;
  IF p_event_date IS NULL OR p_event_date !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Choose an event date in YYYY-MM-DD format.');
  END IF;
  BEGIN
    v_event_date := p_event_date::date;
  EXCEPTION WHEN others THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Choose a valid event date.');
  END;
  v_today := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  IF v_event_date <= v_today THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Please choose a future event date.');
  END IF;
  IF p_guest_count IS NULL OR p_guest_count < 1 OR p_guest_count > 100000 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Guest count must be between 1 and 100000.');
  END IF;
  IF p_message IS NOT NULL AND char_length(p_message) > 1000 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Message must be at most 1000 characters.');
  END IF;

  SELECT * INTO v_venue
    FROM public.venues
   WHERE id = p_venue_id
   FOR UPDATE;
  IF NOT FOUND OR v_venue.deleted_at IS NOT NULL OR v_venue.status <> 'published'
     OR v_venue.verified IS NOT TRUE OR v_venue.owner_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This listing is not accepting inquiries right now.');
  END IF;

  SELECT * INTO v_owner
    FROM public.users
   WHERE id = v_venue.owner_uid
     AND role = 'host'
     AND is_host = true
     AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This listing is not accepting inquiries right now.');
  END IF;

  IF v_venue.min_guest_capacity IS NOT NULL AND v_venue.min_guest_capacity > 0
     AND p_guest_count < v_venue.min_guest_capacity THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', format('This venue needs at least %s guests. Please adjust your count.', v_venue.min_guest_capacity)
    );
  END IF;
  IF v_venue.max_guest_capacity IS NOT NULL AND v_venue.max_guest_capacity > 0
     AND p_guest_count > v_venue.max_guest_capacity THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', format('This venue fits up to %s guests. Please adjust your count.', v_venue.max_guest_capacity)
    );
  END IF;

  v_lead_id := 'lead_' || replace(gen_random_uuid()::text, '-', '');

  INSERT INTO public.leads (
    id, venue_id, owner_uid, guest_uid, guest_name, guest_email, guest_phone,
    event_date, guest_count, event_type, message, time_slot, status,
    created_at, updated_at
  ) VALUES (
    v_lead_id, v_venue.id, v_venue.owner_uid, p_actor_uid,
    btrim(p_guest_name),
    COALESCE(NULLIF(lower(btrim(COALESCE(p_actor_email, ''))), ''), 'mcp-guest@users.citiviser.in'),
    btrim(p_guest_phone),
    p_event_date, p_guest_count,
    COALESCE(NULLIF(btrim(COALESCE(p_event_type, '')), ''), 'Wedding'),
    NULLIF(btrim(COALESCE(p_message, '')), ''),
    NULL, 'new'::public.lead_status, now(), now()
  );

  INSERT INTO public.audit_log (
    id, actor_uid, actor_email, action, target_type, target_id, metadata
  ) VALUES (
    'audit_' || replace(gen_random_uuid()::text, '-', ''),
    p_actor_uid, NULLIF(lower(btrim(COALESCE(p_actor_email, ''))), ''),
    'lead.create', 'lead', v_lead_id,
    jsonb_build_object('venueId', v_venue.id, 'source', 'mcp')
  );

  INSERT INTO public.notifications (id, uid, type, title, message, link, venue_id, read)
  VALUES (
    'notif_' || replace(gen_random_uuid()::text, '-', ''),
    v_owner.id, 'booking_created'::public.notification_type,
    'New inquiry received!',
    format('%s wants to book %s on %s. Submit your quote now before it expires.',
           btrim(p_guest_name), v_venue.property_name, p_event_date),
    '/host/quote/' || v_lead_id, v_venue.id, false
  );

  RETURN jsonb_build_object(
    'ok', true,
    'leadId', v_lead_id,
    'venueId', v_venue.id,
    'venueName', v_venue.property_name,
    'eventDate', p_event_date,
    'status', 'new'
  );
END;
$function$;

-- ── 2. Guest: submit UTR (production text-safe numeric quote) ───────────────
CREATE OR REPLACE FUNCTION public.mcp_submit_utr(
  p_actor_uid text,
  p_actor_email text,
  p_lead_id text,
  p_venue_id text,
  p_utr text
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_venue_id text;
  v_venue public.venues%ROWTYPE;
  v_lead public.leads%ROWTYPE;
  v_utr text;
  v_booking_id text;
  v_quote numeric;
  v_total numeric(12,2);
  v_advance numeric(12,2);
  v_balance numeric(12,2);
  v_now timestamptz := now();
  v_event_start timestamptz;
BEGIN
  IF p_actor_uid IS NULL OR p_actor_uid = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Sign in to Citiviser to submit a UTR.');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.users u
     WHERE u.id = p_actor_uid AND u.supabase_uid = p_actor_uid AND u.deleted_at IS NULL
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Your Citiviser profile is not securely linked yet.');
  END IF;

  v_utr := upper(btrim(COALESCE(p_utr, '')));
  IF v_utr !~ '^[A-Z0-9]{12}$' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'UTR must be exactly 12 alphanumeric characters.');
  END IF;
  IF v_utr ~ '^([A-Z0-9])\1{11}$'
     OR v_utr IN ('123456789012', '098765432109') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Security Engine flagged this UTR as invalid. Please enter the real UTR from your bank app.');
  END IF;
  IF p_lead_id IS NULL OR p_lead_id = '' OR char_length(p_lead_id) > 120
     OR p_venue_id IS NULL OR p_venue_id = '' OR char_length(p_venue_id) > 120 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Lead and venue are required.');
  END IF;

  SELECT venue_id INTO v_venue_id FROM public.leads WHERE id = p_lead_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Inquiry not found. It may have expired.');
  END IF;

  SELECT * INTO v_venue FROM public.venues WHERE id = v_venue_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Venue not found.');
  END IF;

  SELECT * INTO v_lead FROM public.leads WHERE id = p_lead_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Inquiry not found. It may have expired.');
  END IF;

  IF v_lead.venue_id <> v_venue.id OR v_venue.id <> p_venue_id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Venue does not match this inquiry.');
  END IF;
  IF v_lead.guest_uid IS DISTINCT FROM p_actor_uid THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Unauthorised action.');
  END IF;
  IF v_lead.status <> 'quoted' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This inquiry is no longer accepting payments. Please raise a new request.');
  END IF;
  IF v_lead.host_quote_amount IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Host quote is missing. Please wait for the host to send a quote.');
  END IF;
  BEGIN
    v_quote := btrim(v_lead.host_quote_amount::text)::numeric;
  EXCEPTION WHEN others THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Host quote is missing. Please wait for the host to send a quote.');
  END;
  IF v_quote IS NULL OR v_quote <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Host quote is missing. Please wait for the host to send a quote.');
  END IF;

  IF v_lead.expires_at IS NULL OR v_now > v_lead.expires_at THEN
    UPDATE public.leads SET status = 'expired'::public.lead_status, updated_at = v_now WHERE id = p_lead_id;
    RETURN jsonb_build_object('ok', false, 'error', 'This inquiry has expired. Please submit a new request.');
  END IF;

  BEGIN
    v_event_start := ((v_lead.event_date::date)::timestamp AT TIME ZONE 'Asia/Kolkata');
  EXCEPTION WHEN others THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This inquiry event date is invalid. Please submit a new request.');
  END;
  IF v_event_start IS NULL OR v_event_start < v_now + interval '24 hours' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This inquiry event date has already passed. Please submit a new request.');
  END IF;

  IF v_venue.deleted_at IS NOT NULL OR v_venue.status <> 'published' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This venue is not currently published and cannot accept payment. Please contact the host or choose another venue.');
  END IF;
  IF v_venue.host_upi_id IS NULL OR btrim(v_venue.host_upi_id) = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This venue cannot accept payments at this time. Please contact support.');
  END IF;
  IF v_venue.owner_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This venue is not accepting payments yet. Please contact support.');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.bookings b
     WHERE b.venue_id = v_venue.id
       AND b.event_date = v_lead.event_date
       AND b.status IN ('slot_locked'::public.booking_status, 'utr_submitted'::public.booking_status, 'confirmed'::public.booking_status)
       AND b.deleted_at IS NULL
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This slot was just booked by another guest. Please contact the venue for an alternate date.');
  END IF;

  IF EXISTS (SELECT 1 FROM public.utr_ledger WHERE utr = v_utr) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This UTR has already been used. Please verify your transaction history.');
  END IF;

  v_total := round(v_quote, 2)::numeric(12,2);
  v_advance := round(v_total * 20 / 100, 0)::numeric(12,2);
  v_balance := (v_total - v_advance)::numeric(12,2);
  v_booking_id := 'book_' || replace(gen_random_uuid()::text, '-', '');

  INSERT INTO public.bookings (
    id, venue_id, venue_slug, venue_name, venue_city, venue_image, lead_id,
    owner_uid, owner_email, host_name, host_phone, host_upi_id,
    guest_uid, guest_name, guest_email, guest_phone,
    event_date, time_slot, guest_count, event_type, special_requests,
    total_amount, advance_percentage, advance_amount, balance_amount, platform_fee,
    utr, utr_submitted_at, utr_verified, status, created_at, updated_at
  ) VALUES (
    v_booking_id, v_venue.id, v_venue.slug, v_venue.property_name, v_venue.city, v_venue.cover_image, v_lead.id,
    v_venue.owner_uid, COALESCE(v_venue.owner_email, ''), v_venue.owner_name, v_venue.owner_phone, v_venue.host_upi_id,
    p_actor_uid, v_lead.guest_name, COALESCE(v_lead.guest_email, ''), v_lead.guest_phone,
    v_lead.event_date, COALESCE(NULLIF(btrim(COALESCE(v_lead.time_slot, '')), ''), 'TBD'),
    v_lead.guest_count, v_lead.event_type,
    CASE WHEN v_lead.message IS NOT NULL THEN left(v_lead.message, 1000) ELSE NULL END,
    v_total, 20, v_advance, v_balance, 0,
    v_utr, v_now, false, 'utr_submitted'::public.booking_status, v_now, v_now
  );

  UPDATE public.leads SET status = 'pending_utr'::public.lead_status, updated_at = v_now WHERE id = p_lead_id;

  INSERT INTO public.utr_ledger (utr, booking_id, lead_id, guest_uid, status, submitted_at, updated_at)
  VALUES (v_utr, v_booking_id, v_lead.id, p_actor_uid, 'held', v_now, v_now);

  INSERT INTO public.audit_log (
    id, actor_uid, actor_email, action, target_type, target_id, metadata
  ) VALUES (
    'audit_' || replace(gen_random_uuid()::text, '-', ''),
    p_actor_uid, NULLIF(lower(btrim(COALESCE(p_actor_email, ''))), ''),
    'booking.utr_submit', 'booking', v_booking_id,
    jsonb_build_object('leadId', p_lead_id, 'venueId', v_venue.id, 'source', 'mcp')
  );

  INSERT INTO public.notifications (id, uid, type, title, message, link, venue_id, booking_id, read)
  VALUES
    (
      'notif_' || replace(gen_random_uuid()::text, '-', ''),
      v_venue.owner_uid, 'booking_created'::public.notification_type,
      'Guest reports payment - check UTR',
      format('UTR %s submitted by %s for %s on %s. Check your bank and confirm.',
             v_utr, v_lead.guest_name, v_venue.property_name, v_lead.event_date),
      '/host/bookings', v_venue.id, v_booking_id, false
    ),
    (
      'notif_' || replace(gen_random_uuid()::text, '-', ''),
      p_actor_uid, 'booking_created'::public.notification_type,
      'UTR submitted - awaiting host confirmation',
      format('Your UTR for %s on %s was submitted. The host must check it against their bank statement and confirm the booking.',
             v_venue.property_name, v_lead.event_date),
      '/guest', v_venue.id, v_booking_id, false
    );

  RETURN jsonb_build_object(
    'ok', true,
    'bookingId', v_booking_id,
    'leadId', p_lead_id,
    'venueId', v_venue.id,
    'venueName', v_venue.property_name,
    'eventDate', v_lead.event_date,
    'status', 'utr_submitted',
    'totalAmountINR', v_total,
    'advanceAmountINR', v_advance,
    'balanceAmountINR', v_balance
  );
END;
$function$;

-- ── 3. Guest: cancel own booking (production text-safe refund base) ─────────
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
  v_advance numeric := 0;
  v_refund numeric(12,2) := 0;
  v_event_ts timestamptz;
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

  v_payment_verified := (v_booking.utr_verified IS TRUE);
  IF v_payment_verified THEN
    BEGIN
      v_event_ts := (
        (v_booking.event_date::date)
        + CASE
            WHEN v_booking.time_slot ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
              THEN v_booking.time_slot::time
            ELSE time '23:59'
          END
      ) AT TIME ZONE 'Asia/Kolkata';
    EXCEPTION WHEN others THEN
      RETURN jsonb_build_object('ok', false, 'error', 'The event date could not be validated. Contact support before cancelling this booking.');
    END;
    IF v_event_ts IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'error', 'The event date could not be validated. Contact support before cancelling this booking.');
    END IF;
    BEGIN
      v_advance := btrim(COALESCE(v_booking.advance_amount::text, '0'))::numeric;
    EXCEPTION WHEN others THEN
      v_advance := 0;
    END;
    v_hours := extract(epoch FROM (v_event_ts - v_now)) / 3600.0;
    IF v_hours >= 72 THEN
      v_refund := round(v_advance * 0.50, 0)::numeric(12,2);
    ELSIF v_hours >= 24 THEN
      v_refund := round(v_advance * 0.25, 0)::numeric(12,2);
    ELSE
      v_refund := 0;
    END IF;
  END IF;

  UPDATE public.bookings
     SET status = 'cancelled'::public.booking_status,
         utr_rejected_reason = v_reason,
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
    jsonb_build_object('reason', v_reason, 'paymentVerified', v_payment_verified, 'refundAmount', v_refund, 'source', 'mcp')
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
      format('Your booking at %s was cancelled successfully.', v_booking.venue_name),
      '/guest', v_booking.venue_id, v_booking.id, false
    );

  RETURN jsonb_build_object(
    'ok', true,
    'bookingId', p_booking_id,
    'status', 'cancelled',
    'refundAmountINR', v_refund,
    'paymentVerified', v_payment_verified,
    'note', 'Any policy refund is settled off-platform by the host. Citiviser does not send or verify the refund.'
  );
END;
$function$;

-- ── 4. Reassert privileges and verify security properties ────────────────────
DO $privileges$
DECLARE
  signature text;
BEGIN
  FOREACH signature IN ARRAY ARRAY[
    'public.mcp_create_inquiry(text,text,text,text,text,text,integer,text,text)',
    'public.mcp_submit_utr(text,text,text,text,text)',
    'public.mcp_cancel_booking(text,text,text,text)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', signature);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', signature);
  END LOOP;
END
$privileges$;

DO $verify$
DECLARE
  signature text;
BEGIN
  FOREACH signature IN ARRAY ARRAY[
    'public.mcp_create_inquiry(text,text,text,text,text,text,integer,text,text)',
    'public.mcp_submit_utr(text,text,text,text,text)',
    'public.mcp_cancel_booking(text,text,text,text)'
  ] LOOP
    IF NOT has_function_privilege('service_role', signature, 'EXECUTE') THEN
      RAISE EXCEPTION '0013 verification failed: service_role cannot execute %', signature;
    END IF;
    IF has_function_privilege('anon', signature, 'EXECUTE')
       OR has_function_privilege('authenticated', signature, 'EXECUTE') THEN
      RAISE EXCEPTION '0013 verification failed: browser role can execute %', signature;
    END IF;
    IF (
      SELECT prosecdef
        FROM pg_proc
       WHERE oid = signature::regprocedure
    ) THEN
      RAISE EXCEPTION '0013 verification failed: % must be SECURITY INVOKER', signature;
    END IF;
  END LOOP;
END
$verify$;
