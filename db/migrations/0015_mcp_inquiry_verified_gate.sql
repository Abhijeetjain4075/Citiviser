-- 0015_mcp_inquiry_verified_gate.sql
-- Fail-closed gate: MCP create_inquiry accepts only admin-verified listings.
-- Idempotent so databases that already carry the exact gate pass unchanged.

DO $patch$
DECLARE
  v_definition text;
  v_old text;
  v_new text;
BEGIN
  v_definition := pg_get_functiondef(
    'public.mcp_create_inquiry(text,text,text,text,text,text,integer,text,text)'::regprocedure
  );
  IF position('v_venue.verified IS NOT TRUE' IN v_definition) = 0 THEN
    v_old := 'IF NOT FOUND OR v_venue.deleted_at IS NOT NULL OR v_venue.status <> ''published'' OR v_venue.owner_uid IS NULL THEN';
    v_new := 'IF NOT FOUND OR v_venue.deleted_at IS NOT NULL OR v_venue.status <> ''published'' OR v_venue.verified IS NOT TRUE OR v_venue.owner_uid IS NULL THEN';
    IF position(v_old IN v_definition) = 0 THEN
      RAISE EXCEPTION '0015 expected mcp_create_inquiry venue eligibility fragment not found';
    END IF;
    v_definition := replace(v_definition, v_old, v_new);
    EXECUTE v_definition;
  END IF;
END
$patch$;

REVOKE ALL ON FUNCTION public.mcp_create_inquiry(text,text,text,text,text,text,integer,text,text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mcp_create_inquiry(text,text,text,text,text,text,integer,text,text)
  TO service_role;

DO $verify$
DECLARE
  v_definition text;
BEGIN
  v_definition := pg_get_functiondef(
    'public.mcp_create_inquiry(text,text,text,text,text,text,integer,text,text)'::regprocedure
  );
  IF position('v_venue.verified IS NOT TRUE' IN v_definition) = 0 THEN
    RAISE EXCEPTION '0015 mcp_create_inquiry verified gate missing after patch';
  END IF;
  IF has_function_privilege(
       'anon',
       'public.mcp_create_inquiry(text,text,text,text,text,text,integer,text,text)',
       'EXECUTE'
     )
     OR has_function_privilege(
       'authenticated',
       'public.mcp_create_inquiry(text,text,text,text,text,text,integer,text,text)',
       'EXECUTE'
     )
     OR NOT has_function_privilege(
       'service_role',
       'public.mcp_create_inquiry(text,text,text,text,text,text,integer,text,text)',
       'EXECUTE'
     ) THEN
    RAISE EXCEPTION '0015 mcp_create_inquiry grant verification failed';
  END IF;
END
$verify$;
