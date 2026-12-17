-- 0012_mcp_rate_limit_and_actions.sql
--
-- Server-only MCP capabilities for the Citiviser ChatGPT/MCP connection.
--
-- Security contract:
--   * Every function is SECURITY INVOKER, has a fixed empty search_path, and
--     uses schema-qualified identifiers.
--   * Every function is executable only by service_role. PUBLIC, anon and
--     authenticated are explicitly revoked. The MCP Edge Function is the only
--     caller and derives p_actor_uid from the verified OAuth token + canonical
--     identity crosswalk. No tool argument is accepted as an actor identity.
--   * Business failures return a JSON object with ok=false; mutations run in
--     the caller's single RPC transaction and roll back on error.
--   * All workflow locks follow the existing venue -> lead -> booking order.
--   * Writes append immutable audit_log rows and in-app notifications inside
--     the same transaction.

-- ── 1. MCP rate-limit storage and atomic dual-bucket counter ────────────────
CREATE INDEX IF NOT EXISTS rate_limits_mcp_expiry_idx
  ON public.rate_limits (reset_at)
  WHERE key LIKE 'mcp:v1:%';

CREATE OR REPLACE FUNCTION public.consume_citiviser_mcp_rate_limit(
  p_user_key_hash text,
  p_client_key_hash text,
  p_user_limit integer,
  p_client_limit integer,
  p_window_seconds integer
)
RETURNS TABLE (
  allowed boolean,
  user_remaining integer,
  client_remaining integer,
  user_reset_at timestamptz,
  client_reset_at timestamptz
)
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  user_count integer;
  client_count integer;
  user_reset timestamptz;
  client_reset timestamptz;
BEGIN
  IF p_user_key_hash IS NULL
     OR p_user_key_hash !~ '^[0-9a-f]{64}$'
     OR p_client_key_hash IS NULL
     OR p_client_key_hash !~ '^[0-9a-f]{64}$'
  THEN
    RAISE EXCEPTION 'Invalid MCP rate-limit key digest'
      USING ERRCODE = '22023';
  END IF;

  IF p_user_limit IS NULL OR p_user_limit < 1 OR p_user_limit > 10000
     OR p_client_limit IS NULL OR p_client_limit < 1 OR p_client_limit > 100000
     OR p_window_seconds IS NULL OR p_window_seconds < 1 OR p_window_seconds > 3600
  THEN
    RAISE EXCEPTION 'Invalid MCP rate-limit policy'
      USING ERRCODE = '22023';
  END IF;

  -- Opportunistic, non-blocking cleanup of old MCP buckets.
  IF pg_try_advisory_xact_lock(74113984620260411::bigint) THEN
    INSERT INTO public.rate_limits AS cleanup_window (
      key, count, reset_at, updated_at
    )
    VALUES (
      'mcp:v1:cleanup', 1, now() + interval '1 hour', now()
    )
    ON CONFLICT (key) DO UPDATE
      SET count = 1,
          reset_at = now() + interval '1 hour',
          updated_at = now()
      WHERE cleanup_window.reset_at <= now();

    DELETE FROM public.rate_limits
     WHERE key LIKE 'mcp:v1:%'
       AND key <> 'mcp:v1:cleanup'
       AND reset_at < now() - interval '24 hours';
  END IF;

  INSERT INTO public.rate_limits AS current_window (
    key, count, reset_at, updated_at
  )
  VALUES (
    'mcp:v1:user:' || p_user_key_hash,
    1,
    now() + make_interval(secs => p_window_seconds::double precision),
    now()
  )
  ON CONFLICT (key) DO UPDATE
    SET count = CASE
          WHEN current_window.reset_at <= now() THEN 1
          WHEN current_window.count < p_user_limit + 1 THEN current_window.count + 1
          ELSE current_window.count
        END,
        reset_at = CASE
          WHEN current_window.reset_at <= now()
            THEN now() + make_interval(secs => p_window_seconds::double precision)
          ELSE current_window.reset_at
        END,
        updated_at = now()
  RETURNING current_window.count, current_window.reset_at
    INTO user_count, user_reset;

  INSERT INTO public.rate_limits AS current_window (
    key, count, reset_at, updated_at
  )
  VALUES (
    'mcp:v1:client:' || p_client_key_hash,
    1,
    now() + make_interval(secs => p_window_seconds::double precision),
    now()
  )
  ON CONFLICT (key) DO UPDATE
    SET count = CASE
          WHEN current_window.reset_at <= now() THEN 1
          WHEN current_window.count < p_client_limit + 1 THEN current_window.count + 1
          ELSE current_window.count
        END,
        reset_at = CASE
          WHEN current_window.reset_at <= now()
            THEN now() + make_interval(secs => p_window_seconds::double precision)
          ELSE current_window.reset_at
        END,
        updated_at = now()
  RETURNING current_window.count, current_window.reset_at
    INTO client_count, client_reset;

  RETURN QUERY
  SELECT
    user_count <= p_user_limit AND client_count <= p_client_limit,
    CASE WHEN user_count >= p_user_limit THEN 0 ELSE p_user_limit - user_count END,
    CASE WHEN client_count >= p_client_limit THEN 0 ELSE p_client_limit - client_count END,
    user_reset,
    client_reset;
END;
$function$;

-- ── 2. Guest: create an inquiry ─────────────────────────────────────────────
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
  IF NOT FOUND OR v_venue.deleted_at IS NOT NULL OR v_venue.status <> 'published' OR v_venue.owner_uid IS NULL THEN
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

-- ── 3. Host: submit a quote for an inquiry ──────────────────────────────────
CREATE OR REPLACE FUNCTION public.mcp_submit_quote(
  p_actor_uid text,
  p_actor_email text,
  p_lead_id text,
  p_host_quote_amount numeric,
  p_host_quote text,
  p_time_slot text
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
  v_expires_at timestamptz;
BEGIN
  IF p_actor_uid IS NULL OR p_actor_uid = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Sign in to Citiviser to submit a quote.');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.users u
     WHERE u.id = p_actor_uid AND u.supabase_uid = p_actor_uid AND u.deleted_at IS NULL
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Your Citiviser profile is not securely linked yet.');
  END IF;
  IF p_lead_id IS NULL OR p_lead_id = '' OR char_length(p_lead_id) > 120 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'A valid inquiry is required.');
  END IF;
  IF p_host_quote_amount IS NULL OR p_host_quote_amount < 500 OR p_host_quote_amount > 10000000 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Quote must be between INR 500 and INR 10000000.');
  END IF;
  IF p_host_quote IS NOT NULL AND char_length(p_host_quote) > 2000 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Quote terms must be at most 2000 characters.');
  END IF;
  IF p_time_slot IS NOT NULL AND char_length(p_time_slot) > 40 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Time slot must be at most 40 characters.');
  END IF;

  SELECT venue_id INTO v_venue_id
    FROM public.leads
   WHERE id = p_lead_id AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Inquiry not found.');
  END IF;

  SELECT * INTO v_venue FROM public.venues WHERE id = v_venue_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Venue not found.');
  END IF;

  SELECT * INTO v_lead FROM public.leads WHERE id = p_lead_id FOR UPDATE;
  IF NOT FOUND OR v_lead.deleted_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Inquiry not found.');
  END IF;

  IF v_lead.venue_id <> v_venue.id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Inquiry and venue do not match.');
  END IF;
  IF v_venue.deleted_at IS NOT NULL OR v_venue.status <> 'published' OR v_venue.owner_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This listing is not currently accepting quotes.');
  END IF;
  IF v_venue.owner_uid <> p_actor_uid THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Unauthorized. This inquiry is not for your venue.');
  END IF;
  IF v_lead.status NOT IN ('new', 'pinged') THEN
    RETURN jsonb_build_object('ok', false, 'error', format('Cannot quote a lead in "%s" state.', v_lead.status));
  END IF;

  v_expires_at := now() + interval '48 hours';

  UPDATE public.leads
     SET status = 'quoted'::public.lead_status,
         host_quote = NULLIF(btrim(COALESCE(p_host_quote, '')), ''),
         host_quote_amount = round(p_host_quote_amount, 2)::numeric(12,2),
         time_slot = COALESCE(NULLIF(btrim(COALESCE(p_time_slot, '')), ''), time_slot),
         expires_at = v_expires_at,
         read_by_host = true,
         host_viewed_at = COALESCE(host_viewed_at, now()),
         updated_at = now()
   WHERE id = p_lead_id;

  INSERT INTO public.audit_log (
    id, actor_uid, actor_email, action, target_type, target_id, metadata
  ) VALUES (
    'audit_' || replace(gen_random_uuid()::text, '-', ''),
    p_actor_uid, NULLIF(lower(btrim(COALESCE(p_actor_email, ''))), ''),
    'lead.quote', 'lead', p_lead_id,
    jsonb_build_object('amount', round(p_host_quote_amount, 2)::text, 'venueId', v_venue.id, 'source', 'mcp')
  );

  IF v_lead.guest_uid IS NOT NULL THEN
    INSERT INTO public.notifications (id, uid, type, title, message, link, venue_id, read)
    VALUES (
      'notif_' || replace(gen_random_uuid()::text, '-', ''),
      v_lead.guest_uid, 'booking_created'::public.notification_type,
      'You have received a quote!',
      'The host has sent a quote. Review the terms; if you accept, payment is made directly to the host by UPI. The inquiry is not confirmed until the host confirms it.',
      '/track/' || p_lead_id, v_venue.id, false
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'leadId', p_lead_id,
    'status', 'quoted',
    'hostQuoteAmount', round(p_host_quote_amount, 2)::numeric,
    'expiresAt', to_char(v_expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  );
END;
$function$;

-- ── 4. Guest: submit UTR and create the booking record ──────────────────────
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
  IF v_lead.host_quote_amount IS NULL OR v_lead.host_quote_amount <= 0 THEN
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

  v_total := round(v_lead.host_quote_amount, 2)::numeric(12,2);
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

-- ── 5. Guest: cancel own booking ────────────────────────────────────────────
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
    v_hours := extract(epoch FROM (v_event_ts - v_now)) / 3600.0;
    IF v_hours >= 72 THEN
      v_refund := round(v_booking.advance_amount * 0.50, 0)::numeric(12,2);
    ELSIF v_hours >= 24 THEN
      v_refund := round(v_booking.advance_amount * 0.25, 0)::numeric(12,2);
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

-- ── 6. Host: confirm booking after checking the UTR ─────────────────────────
CREATE OR REPLACE FUNCTION public.mcp_confirm_booking(
  p_actor_uid text,
  p_actor_email text,
  p_booking_id text
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_booking public.bookings%ROWTYPE;
  v_now timestamptz := now();
BEGIN
  IF p_actor_uid IS NULL OR p_actor_uid = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Sign in to Citiviser to confirm a booking.');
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
  IF v_booking.owner_uid <> p_actor_uid THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Unauthorized. You do not own this venue booking.');
  END IF;
  IF v_booking.deleted_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Booking not found.');
  END IF;
  IF v_booking.status <> 'utr_submitted' THEN
    RETURN jsonb_build_object('ok', false, 'error', format('Cannot confirm a booking in "%s" state.', v_booking.status));
  END IF;

  UPDATE public.bookings
     SET status = 'confirmed'::public.booking_status,
         utr_verified = true,
         utr_verified_at = v_now,
         updated_at = v_now
   WHERE id = p_booking_id;

  IF v_booking.lead_id IS NOT NULL THEN
    UPDATE public.leads
       SET status = 'accepted'::public.lead_status, updated_at = v_now
     WHERE id = v_booking.lead_id;
  END IF;

  INSERT INTO public.audit_log (
    id, actor_uid, actor_email, action, target_type, target_id, metadata
  ) VALUES (
    'audit_' || replace(gen_random_uuid()::text, '-', ''),
    p_actor_uid, NULLIF(lower(btrim(COALESCE(p_actor_email, ''))), ''),
    'booking.confirm', 'booking', p_booking_id,
    jsonb_build_object('source', 'mcp')
  );

  INSERT INTO public.notifications (id, uid, type, title, message, link, venue_id, booking_id, read)
  VALUES (
    'notif_' || replace(gen_random_uuid()::text, '-', ''),
    v_booking.guest_uid, 'booking_confirmed'::public.notification_type,
    'Booking confirmed!',
    format('%s is yours on %s. See you there!', v_booking.venue_name, v_booking.event_date),
    '/guest', v_booking.venue_id, v_booking.id, false
  );

  RETURN jsonb_build_object(
    'ok', true,
    'bookingId', p_booking_id,
    'status', 'confirmed',
    'eventDate', v_booking.event_date,
    'venueName', v_booking.venue_name
  );
END;
$function$;

-- ── 7. Host: reject a submitted UTR ─────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.mcp_reject_utr(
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
  v_reason text := left(COALESCE(NULLIF(btrim(COALESCE(p_reason, '')), ''), 'Host rejected the UTR'), 300);
  v_now timestamptz := now();
BEGIN
  IF p_actor_uid IS NULL OR p_actor_uid = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Sign in to Citiviser to reject a UTR.');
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
  IF v_booking.owner_uid <> p_actor_uid THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Unauthorized. You do not own this venue booking.');
  END IF;
  IF v_booking.deleted_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Booking not found.');
  END IF;
  IF v_booking.status <> 'utr_submitted' THEN
    RETURN jsonb_build_object('ok', false, 'error', format('Cannot reject a booking in "%s" state.', v_booking.status));
  END IF;

  UPDATE public.bookings
     SET status = 'cancelled'::public.booking_status,
         utr_rejected_reason = 'Host rejected: ' || v_reason,
         utr_verified = false,
         updated_at = v_now
   WHERE id = p_booking_id;

  IF v_booking.utr IS NOT NULL THEN
    UPDATE public.utr_ledger
       SET status = 'rejected', updated_at = v_now
     WHERE utr = v_booking.utr;
  END IF;

  IF v_booking.lead_id IS NOT NULL THEN
    UPDATE public.leads
       SET status = 'quoted'::public.lead_status, updated_at = v_now
     WHERE id = v_booking.lead_id;
  END IF;

  INSERT INTO public.audit_log (
    id, actor_uid, actor_email, action, target_type, target_id, metadata
  ) VALUES (
    'audit_' || replace(gen_random_uuid()::text, '-', ''),
    p_actor_uid, NULLIF(lower(btrim(COALESCE(p_actor_email, ''))), ''),
    'booking.reject', 'booking', p_booking_id,
    jsonb_build_object('reason', v_reason, 'source', 'mcp')
  );

  INSERT INTO public.notifications (id, uid, type, title, message, link, venue_id, booking_id, read)
  VALUES (
    'notif_' || replace(gen_random_uuid()::text, '-', ''),
    v_booking.guest_uid, 'booking_cancelled'::public.notification_type,
    'Booking cancelled by host',
    format('The host could not confirm the submitted UTR for %s on %s. This booking is not confirmed. Check your bank transaction and contact the host before taking further action.',
           v_booking.venue_name, v_booking.event_date),
    '/guest', v_booking.venue_id, v_booking.id, false
  );

  RETURN jsonb_build_object(
    'ok', true,
    'bookingId', p_booking_id,
    'status', 'cancelled',
    'leadStatus', 'quoted',
    'reason', v_reason
  );
END;
$function$;

-- ── 8. Guest preferences update ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.mcp_save_preferences(
  p_actor_uid text,
  p_actor_email text,
  p_preferences jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = ''
AS $function$
BEGIN
  IF p_actor_uid IS NULL OR p_actor_uid = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Sign in to Citiviser to save preferences.');
  END IF;
  IF p_preferences IS NULL OR jsonb_typeof(p_preferences) <> 'object' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid preferences payload.');
  END IF;
  UPDATE public.users
     SET preferences = p_preferences,
         updated_at = now()
   WHERE id = p_actor_uid
     AND supabase_uid = p_actor_uid
     AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Your Citiviser profile is not securely linked yet.');
  END IF;

  INSERT INTO public.audit_log (
    id, actor_uid, actor_email, action, target_type, target_id, metadata
  ) VALUES (
    'audit_' || replace(gen_random_uuid()::text, '-', ''),
    p_actor_uid, NULLIF(lower(btrim(COALESCE(p_actor_email, ''))), ''),
    'preferences.update', 'user', p_actor_uid,
    jsonb_build_object('source', 'mcp')
  );

  RETURN jsonb_build_object('ok', true, 'preferences', p_preferences);
END;
$function$;

-- ── 9. Privileges and verification ──────────────────────────────────────────
DO $privileges$
DECLARE
  signature text;
BEGIN
  FOREACH signature IN ARRAY ARRAY[
    'public.consume_citiviser_mcp_rate_limit(text,text,integer,integer,integer)',
    'public.mcp_create_inquiry(text,text,text,text,text,text,integer,text,text)',
    'public.mcp_submit_quote(text,text,text,numeric,text,text)',
    'public.mcp_submit_utr(text,text,text,text,text)',
    'public.mcp_cancel_booking(text,text,text,text)',
    'public.mcp_confirm_booking(text,text,text)',
    'public.mcp_reject_utr(text,text,text,text)',
    'public.mcp_save_preferences(text,text,jsonb)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', signature);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', signature);
  END LOOP;

  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.rate_limits TO service_role;
END
$privileges$;

DO $verify$
DECLARE
  signature text;
BEGIN
  FOREACH signature IN ARRAY ARRAY[
    'public.consume_citiviser_mcp_rate_limit(text,text,integer,integer,integer)',
    'public.mcp_create_inquiry(text,text,text,text,text,text,integer,text,text)',
    'public.mcp_submit_quote(text,text,text,numeric,text,text)',
    'public.mcp_submit_utr(text,text,text,text,text)',
    'public.mcp_cancel_booking(text,text,text,text)',
    'public.mcp_confirm_booking(text,text,text)',
    'public.mcp_reject_utr(text,text,text,text)',
    'public.mcp_save_preferences(text,text,jsonb)'
  ] LOOP
    IF NOT has_function_privilege('service_role', signature, 'EXECUTE') THEN
      RAISE EXCEPTION '0012 verification failed: service_role cannot execute %', signature;
    END IF;
    IF has_function_privilege('anon', signature, 'EXECUTE')
       OR has_function_privilege('authenticated', signature, 'EXECUTE') THEN
      RAISE EXCEPTION '0012 verification failed: browser role can execute %', signature;
    END IF;
    IF (
      SELECT prosecdef
        FROM pg_proc
       WHERE oid = signature::regprocedure
    ) THEN
      RAISE EXCEPTION '0012 verification failed: % must be SECURITY INVOKER', signature;
    END IF;
  END LOOP;
END
$verify$;
