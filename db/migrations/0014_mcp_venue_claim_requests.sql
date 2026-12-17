-- 0014_mcp_venue_claim_requests.sql
-- Expose only the claimant's request step through MCP.
-- Ownership transfer, host promotion, evidence review and publication remain
-- exclusively in the existing administrator workflow (app/actions/venueClaims.ts).

CREATE OR REPLACE FUNCTION public.mcp_request_venue_claim(
  p_actor_uid text,
  p_actor_email text,
  p_venue_id text,
  p_authority_relationship text,
  p_declaration_accepted boolean
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_venue public.venues%ROWTYPE;
  v_request_id text;
  v_pending_request boolean;
BEGIN
  IF p_actor_uid IS NULL OR p_actor_uid = '' OR char_length(p_actor_uid) > 128 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Sign in to Citiviser to request a listing claim.');
  END IF;

  IF p_actor_email IS NULL
     OR char_length(btrim(p_actor_email)) < 3
     OR char_length(btrim(p_actor_email)) > 254
     OR position('@' IN btrim(p_actor_email)) < 2 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'A currently verified email address is required.');
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.users u
     WHERE u.id = p_actor_uid
       AND u.supabase_uid = p_actor_uid
       AND u.deleted_at IS NULL
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Your Citiviser profile is not securely linked yet.');
  END IF;

  IF p_venue_id IS NULL OR p_venue_id = '' OR char_length(p_venue_id) > 120 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'A valid listing is required.');
  END IF;

  IF p_authority_relationship IS DISTINCT FROM 'owner'
     OR p_declaration_accepted IS DISTINCT FROM true THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'Only a legal property owner who explicitly accepts the declaration may submit this claim request.'
    );
  END IF;

  -- The venue is the serialization root. This matches the website's existing
  -- venue-claim workflow and serializes claim attempts against inquiries/UTR.
  SELECT *
    INTO v_venue
    FROM public.venues
   WHERE id = p_venue_id
   FOR UPDATE;

  IF NOT FOUND
     OR v_venue.deleted_at IS NOT NULL
     OR v_venue.owner_uid IS NOT NULL
     OR v_venue.status::text NOT IN ('unclaimed', 'published') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This listing is no longer available for a claim request.');
  END IF;

  -- Lock and revalidate the canonical claimant after the parent venue.
  PERFORM 1
    FROM public.users u
   WHERE u.id = p_actor_uid
     AND u.supabase_uid = p_actor_uid
     AND u.deleted_at IS NULL
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Your canonical account changed during the claim request. Please sign in again.');
  END IF;

  -- Do not permit ownership to move while guests have active reservations or
  -- inquiry workflows attached to this listing.
  PERFORM 1
    FROM public.bookings b
   WHERE b.venue_id = p_venue_id
     AND b.status::text IN ('slot_locked', 'utr_submitted', 'confirmed')
     AND b.deleted_at IS NULL
   LIMIT 1
   FOR UPDATE;

  IF FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This listing has an active reservation and requires manual support review.');
  END IF;

  PERFORM 1
    FROM public.leads l
   WHERE l.venue_id = p_venue_id
     AND l.status::text IN ('new', 'pinged', 'quoted', 'pending_utr', 'accepted', 'paid')
     AND l.deleted_at IS NULL
   LIMIT 1
   FOR UPDATE;

  IF FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This listing has an existing guest inquiry or quote and requires manual support review.');
  END IF;

  -- Existing unreviewed requests block a second request for the same listing.
  -- A rejected/approved request has a matching append-only review event.
  PERFORM 1
    FROM public.moderation_logs r
   WHERE r.type = 'venue_claim_request'
     AND r.doc_id = p_venue_id
   FOR UPDATE;

  SELECT EXISTS (
    SELECT 1
      FROM public.moderation_logs request_event
     WHERE request_event.type = 'venue_claim_request'
       AND request_event.doc_id = p_venue_id
       AND NOT EXISTS (
         SELECT 1
           FROM public.moderation_logs review_event
          WHERE review_event.type = 'venue_claim_review'
            AND review_event.doc_id = request_event.id
       )
  )
  INTO v_pending_request;

  IF v_pending_request THEN
    RETURN jsonb_build_object('ok', false, 'error', 'A claim request for this listing is already under review.');
  END IF;

  v_request_id := 'claim_' || replace(gen_random_uuid()::text, '-', '');

  INSERT INTO public.moderation_logs (
    id, type, doc_id, author_uid, decision, reason, scores, created_at
  ) VALUES (
    v_request_id,
    'venue_claim_request',
    p_venue_id,
    p_actor_uid,
    'submitted',
    'Claimant confirmed they can provide independent evidence of authority; no ownership or access is granted by this request.',
    jsonb_build_object(
      'authorityRelationship', 'owner',
      'declarationAccepted', true,
      'schemaVersion', 1,
      'source', 'mcp'
    ),
    now()
  );

  -- This is a request-only action. There is intentionally no UPDATE to users
  -- or venues and no host-role promotion in this function.
  INSERT INTO public.audit_log (
    id, actor_uid, actor_email, action, target_type, target_id,
    ip, user_agent, metadata, created_at
  ) VALUES (
    'audit_' || replace(gen_random_uuid()::text, '-', ''),
    p_actor_uid,
    lower(btrim(p_actor_email)),
    'venue.claim.requested',
    'venue',
    p_venue_id,
    NULL,
    'ChatGPT MCP',
    jsonb_build_object(
      'requestId', v_request_id,
      'authorityRelationship', 'owner',
      'declarationAccepted', true,
      'ownershipTransferred', false,
      'status', 'submitted',
      'source', 'mcp'
    ),
    now()
  );

  RETURN jsonb_build_object(
    'ok', true,
    'requestId', v_request_id,
    'venueId', p_venue_id,
    'status', 'submitted',
    'ownershipTransferred', false
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.mcp_request_venue_claim(text, text, text, text, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mcp_request_venue_claim(text, text, text, text, boolean)
  TO service_role;

DO $verify$
BEGIN
  IF has_function_privilege(
       'anon',
       'public.mcp_request_venue_claim(text,text,text,text,boolean)',
       'EXECUTE'
     )
     OR has_function_privilege(
       'authenticated',
       'public.mcp_request_venue_claim(text,text,text,text,boolean)',
       'EXECUTE'
     )
     OR NOT has_function_privilege(
       'service_role',
       'public.mcp_request_venue_claim(text,text,text,text,boolean)',
       'EXECUTE'
     ) THEN
    RAISE EXCEPTION '0014 venue claim request RPC grant verification failed';
  END IF;
END
$verify$;
