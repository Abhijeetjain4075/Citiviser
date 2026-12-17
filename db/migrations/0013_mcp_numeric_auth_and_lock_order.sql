-- 0013_mcp_numeric_auth_and_lock_order.sql
--
-- Repairs the MCP booking workflow against the current production schema:
--   * legacy quote/booking monetary columns are TEXT, not numeric;
--   * host mutations must independently require an active verified host;
--   * cancellation and host booking decisions lock venue -> lead -> booking,
--     matching the guest UTR-submit and quote paths.
--
-- This migration is fail-closed. It patches only exact, reviewed function
-- fragments and aborts atomically when the deployed function text differs.
-- Stage against a disposable Supabase/PostgreSQL database before production.

CREATE OR REPLACE FUNCTION public.citiviser_mcp_parse_amount(p_value text)
RETURNS numeric(12,2)
LANGUAGE plpgsql
IMMUTABLE
STRICT
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_amount numeric;
  v_text text := btrim(p_value);
BEGIN
  -- No signs, commas, exponent notation, locale decimals, or >2 fractional
  -- digits. Reject malformed values instead of coercing them to zero.
  IF v_text !~ '^(0|[1-9][0-9]{0,7})([.][0-9]{1,2})?$' THEN
    RETURN NULL;
  END IF;

  v_amount := v_text::numeric;
  IF v_amount <= 0 OR v_amount > 10000000 THEN
    RETURN NULL;
  END IF;

  RETURN v_amount::numeric(12,2);
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$function$;

DO $patch$
DECLARE
  v_definition text;
  v_old text;
  v_new text;
BEGIN
  -- Guest UTR submission: parse the legacy TEXT quote once, then use numeric
  -- arithmetic only. Invalid stored values return a business error.
  v_definition := pg_get_functiondef(
    'public.mcp_submit_utr(text,text,text,text,text)'::regprocedure
  );
  v_old := 'IF v_lead.host_quote_amount IS NULL OR v_lead.host_quote_amount <= 0 THEN';
  v_new := 'IF public.citiviser_mcp_parse_amount(v_lead.host_quote_amount) IS NULL THEN';
  IF position(v_old IN v_definition) = 0 THEN
    RAISE EXCEPTION '0013 expected mcp_submit_utr quote validation fragment not found';
  END IF;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := 'v_total := round(v_lead.host_quote_amount, 2)::numeric(12,2);';
  v_new := 'v_total := public.citiviser_mcp_parse_amount(v_lead.host_quote_amount);';
  IF position(v_old IN v_definition) = 0 THEN
    RAISE EXCEPTION '0013 expected mcp_submit_utr total conversion fragment not found';
  END IF;
  v_definition := replace(v_definition, v_old, v_new);
  EXECUTE v_definition;

  -- Host quote/confirm/reject RPCs must enforce role and email verification
  -- even if a future Edge handler accidentally omits its host guard.
  FOREACH v_definition IN ARRAY ARRAY[
    pg_get_functiondef('public.mcp_submit_quote(text,text,text,numeric,text,text)'::regprocedure),
    pg_get_functiondef('public.mcp_confirm_booking(text,text,text)'::regprocedure),
    pg_get_functiondef('public.mcp_reject_utr(text,text,text,text)'::regprocedure)
  ] LOOP
    v_old := 'WHERE u.id = p_actor_uid AND u.supabase_uid = p_actor_uid AND u.deleted_at IS NULL';
    v_new := 'WHERE u.id = p_actor_uid AND u.supabase_uid = p_actor_uid AND u.deleted_at IS NULL' ||
      ' AND u.role::text = ''host'' AND u.is_host IS TRUE AND u.email_verified IS TRUE';
    IF position(v_old IN v_definition) = 0 THEN
      RAISE EXCEPTION '0013 expected canonical host identity check not found';
    END IF;
    v_definition := replace(v_definition, v_old, v_new);
    EXECUTE v_definition;
  END LOOP;

  -- Standardize the mutable booking workflows on the global lock order:
  -- venue -> lead (when present) -> booking. This removes the prior
  -- booking -> lead inversion against UTR submission and quoting.
  v_definition := pg_get_functiondef(
    'public.mcp_cancel_booking(text,text,text,text)'::regprocedure
  );
  v_old := '  v_booking public.bookings%ROWTYPE;';
  v_new := v_old || chr(10) || '  v_venue_id text;' || chr(10) || '  v_lead_id text;' || chr(10) || '  v_advance_amount numeric(12,2);';
  IF position(v_old IN v_definition) = 0 THEN
    RAISE EXCEPTION '0013 expected cancel booking declarations not found';
  END IF;
  v_definition := replace(v_definition, v_old, v_new);
  v_old := 'SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id FOR UPDATE;';
  v_new := 'SELECT b.venue_id, b.lead_id' || chr(10) ||
    '    INTO v_venue_id, v_lead_id' || chr(10) ||
    '    FROM public.bookings b' || chr(10) ||
    '   WHERE b.id = p_booking_id AND b.deleted_at IS NULL;' || chr(10) ||
    '  IF NOT FOUND THEN' || chr(10) ||
    '    RETURN jsonb_build_object(''ok'', false, ''error'', ''Booking not found.'');' || chr(10) ||
    '  END IF;' || chr(10) ||
    '  PERFORM 1 FROM public.venues v WHERE v.id = v_venue_id FOR UPDATE;' || chr(10) ||
    '  IF NOT FOUND THEN' || chr(10) ||
    '    RETURN jsonb_build_object(''ok'', false, ''error'', ''Booking venue not found.'');' || chr(10) ||
    '  END IF;' || chr(10) ||
    '  IF v_lead_id IS NOT NULL THEN' || chr(10) ||
    '    PERFORM 1 FROM public.leads l WHERE l.id = v_lead_id FOR UPDATE;' || chr(10) ||
    '    IF NOT FOUND THEN' || chr(10) ||
    '      RETURN jsonb_build_object(''ok'', false, ''error'', ''Booking inquiry not found.'');' || chr(10) ||
    '    END IF;' || chr(10) ||
    '  END IF;' || chr(10) ||
    '  SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id FOR UPDATE;';
  IF position(v_old IN v_definition) = 0 THEN
    RAISE EXCEPTION '0013 expected cancel booking lock fragment not found';
  END IF;
  v_definition := replace(v_definition, v_old, v_new);
  -- Revalidate the immutable parent pointers after obtaining the booking lock.
  v_old := '  SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id FOR UPDATE;';
  v_new := v_old || chr(10) ||
    '  IF v_booking.venue_id IS DISTINCT FROM v_venue_id OR v_booking.lead_id IS DISTINCT FROM v_lead_id THEN' || chr(10) ||
    '    RETURN jsonb_build_object(''ok'', false, ''error'', ''Booking changed during this request. Please retry.'');' || chr(10) ||
    '  END IF;';
  IF position(v_old IN v_definition) = 0 THEN
    RAISE EXCEPTION '0013 expected cancel booking revalidation anchor not found';
  END IF;
  v_definition := replace(v_definition, v_old, v_new);
  v_old := '  v_payment_verified := (v_booking.utr_verified IS TRUE);';
  v_new := v_old || chr(10) ||
    '  IF v_payment_verified THEN' || chr(10) ||
    '    v_advance_amount := public.citiviser_mcp_parse_amount(v_booking.advance_amount);' || chr(10) ||
    '    IF v_advance_amount IS NULL THEN' || chr(10) ||
    '      RETURN jsonb_build_object(''ok'', false, ''error'', ''The verified booking advance amount is invalid. Contact support before cancelling.'');' || chr(10) ||
    '    END IF;' || chr(10) ||
    '  END IF;';
  IF position(v_old IN v_definition) = 0 THEN
    RAISE EXCEPTION '0013 expected cancel payment verification fragment not found';
  END IF;
  v_definition := replace(v_definition, v_old, v_new);
  v_old := 'round(v_booking.advance_amount * 0.50, 0)';
  IF position(v_old IN v_definition) = 0 THEN
    RAISE EXCEPTION '0013 expected 50 percent refund fragment not found';
  END IF;
  v_definition := replace(v_definition, v_old, 'round(v_advance_amount * 0.50, 0)');
  v_old := 'round(v_booking.advance_amount * 0.25, 0)';
  IF position(v_old IN v_definition) = 0 THEN
    RAISE EXCEPTION '0013 expected 25 percent refund fragment not found';
  END IF;
  v_definition := replace(v_definition, v_old, 'round(v_advance_amount * 0.25, 0)');
  EXECUTE v_definition;

  -- Host confirmation and rejection get the same parent-first lock order and
  -- revalidate the booking pointers after the booking row has been locked.
  FOREACH v_definition IN ARRAY ARRAY[
    pg_get_functiondef('public.mcp_confirm_booking(text,text,text)'::regprocedure),
    pg_get_functiondef('public.mcp_reject_utr(text,text,text,text)'::regprocedure)
  ] LOOP
    v_old := '  v_booking public.bookings%ROWTYPE;';
    v_new := v_old || chr(10) || '  v_venue_id text;' || chr(10) || '  v_lead_id text;';
    IF position(v_old IN v_definition) = 0 THEN
      RAISE EXCEPTION '0013 expected host booking declarations not found';
    END IF;
    v_definition := replace(v_definition, v_old, v_new);
    v_old := 'SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id FOR UPDATE;';
    v_new := 'SELECT b.venue_id, b.lead_id' || chr(10) ||
      '    INTO v_venue_id, v_lead_id' || chr(10) ||
      '    FROM public.bookings b' || chr(10) ||
      '   WHERE b.id = p_booking_id AND b.deleted_at IS NULL;' || chr(10) ||
      '  IF NOT FOUND THEN' || chr(10) ||
      '    RETURN jsonb_build_object(''ok'', false, ''error'', ''Booking not found.'');' || chr(10) ||
      '  END IF;' || chr(10) ||
      '  PERFORM 1 FROM public.venues v WHERE v.id = v_venue_id FOR UPDATE;' || chr(10) ||
      '  IF NOT FOUND THEN' || chr(10) ||
      '    RETURN jsonb_build_object(''ok'', false, ''error'', ''Booking venue not found.'');' || chr(10) ||
      '  END IF;' || chr(10) ||
      '  IF v_lead_id IS NOT NULL THEN' || chr(10) ||
      '    PERFORM 1 FROM public.leads l WHERE l.id = v_lead_id FOR UPDATE;' || chr(10) ||
      '    IF NOT FOUND THEN' || chr(10) ||
      '      RETURN jsonb_build_object(''ok'', false, ''error'', ''Booking inquiry not found.'');' || chr(10) ||
      '    END IF;' || chr(10) ||
      '  END IF;' || chr(10) ||
      '  SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id FOR UPDATE;';
    IF position(v_old IN v_definition) = 0 THEN
      RAISE EXCEPTION '0013 expected host booking lock fragment not found';
    END IF;
    v_definition := replace(v_definition, v_old, v_new);

    IF position('IF v_booking.owner_uid <> p_actor_uid THEN' IN v_definition) > 0 THEN
      v_old := '  IF v_booking.owner_uid <> p_actor_uid THEN';
      v_new := '  IF v_booking.venue_id IS DISTINCT FROM v_venue_id OR v_booking.lead_id IS DISTINCT FROM v_lead_id THEN' || chr(10) ||
        '    RETURN jsonb_build_object(''ok'', false, ''error'', ''Booking changed during this request. Please retry.'');' || chr(10) ||
        '  END IF;' || chr(10) || v_old;
|| v_old;
    ELSE
      v_old := '  IF v_booking.guest_uid <> p_actor_uid THEN';
      v_new := '  IF v_booking.venue_id IS DISTINCT FROM v_venue_id OR v_booking.lead_id IS DISTINCT FROM v_lead_id THEN' || chr(10) ||
        '    RETURN jsonb_build_object(''ok'', false, ''error'', ''Booking changed during this request. Please retry.'');' || chr(10) ||
        '  END IF;' || chr(10) || v_old;
|| v_old;
    END IF;
    IF position(v_old IN v_definition) = 0 THEN
      RAISE EXCEPTION '0013 expected booking ownership check not found';
    END IF;
    v_definition := replace(v_definition, v_old, v_new);
    EXECUTE v_definition;
  END LOOP;
END
$patch$;

REVOKE ALL ON FUNCTION public.citiviser_mcp_parse_amount(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.citiviser_mcp_parse_amount(text) TO service_role;

DO $verify$
BEGIN
  IF public.citiviser_mcp_parse_amount('500') IS DISTINCT FROM 500.00::numeric THEN
    RAISE EXCEPTION '0013 amount parser integer self-test failed';
  END IF;
  IF public.citiviser_mcp_parse_amount('500.25') IS DISTINCT FROM 500.25::numeric THEN
    RAISE EXCEPTION '0013 amount parser decimal self-test failed';
  END IF;
  IF public.citiviser_mcp_parse_amount('1,000') IS NOT NULL
     OR public.citiviser_mcp_parse_amount('1e3') IS NOT NULL
     OR public.citiviser_mcp_parse_amount('-1') IS NOT NULL
     OR public.citiviser_mcp_parse_amount('1.001') IS NOT NULL
     OR public.citiviser_mcp_parse_amount('10000000.01') IS NOT NULL
     OR public.citiviser_mcp_parse_amount('0') IS NOT NULL THEN
    RAISE EXCEPTION '0013 amount parser rejection self-test failed';
  END IF;

  IF has_function_privilege('anon', 'public.citiviser_mcp_parse_amount(text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.citiviser_mcp_parse_amount(text)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.citiviser_mcp_parse_amount(text)', 'EXECUTE') THEN
    RAISE EXCEPTION '0013 amount parser grant verification failed';
  END IF;
END
$verify$;
