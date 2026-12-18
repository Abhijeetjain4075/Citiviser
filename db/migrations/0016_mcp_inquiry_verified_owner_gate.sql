-- 0016_mcp_inquiry_verified_owner_gate.sql
-- Defense in depth: inquiry creation must enforce the same canonical,
-- verified-host owner contract as MCP public discovery and payment reads.
-- Patch the deployed function definition fail-closed so an unexpected body
-- cannot silently retain weaker owner eligibility.

DO $patch$
DECLARE
  v_definition text;
  v_old text;
  v_new text;
  v_has_canonical_owner boolean;
  v_has_verified_email boolean;
BEGIN
  v_definition := pg_get_functiondef(
    'public.mcp_create_inquiry(text,text,text,text,text,text,integer,text,text)'::regprocedure
  );

  v_has_canonical_owner :=
    position('AND supabase_uid = v_venue.owner_uid' IN v_definition) > 0;
  v_has_verified_email :=
    position('AND email_verified IS TRUE' IN v_definition) > 0;

  IF v_has_canonical_owner AND v_has_verified_email THEN
    NULL; -- exact invariant already present; safe replay
  ELSIF v_has_canonical_owner OR v_has_verified_email THEN
    RAISE EXCEPTION
      '0016 found a partially applied mcp_create_inquiry owner gate; manual review required';
  ELSE
    v_old := 'AND role = ''host''' || chr(10) ||
             '     AND is_host = true' || chr(10) ||
             '     AND deleted_at IS NULL;';
    v_new := 'AND supabase_uid = v_venue.owner_uid' || chr(10) ||
             '     AND role = ''host''' || chr(10) ||
             '     AND is_host IS TRUE' || chr(10) ||
             '     AND email_verified IS TRUE' || chr(10) ||
             '     AND deleted_at IS NULL;';

    IF position(v_old IN v_definition) = 0 THEN
      RAISE EXCEPTION
        '0016 expected mcp_create_inquiry owner eligibility fragment not found';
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

  IF position('AND supabase_uid = v_venue.owner_uid' IN v_definition) = 0
     OR position('AND role = ''host''' IN v_definition) = 0
     OR position('AND is_host IS TRUE' IN v_definition) = 0
     OR position('AND email_verified IS TRUE' IN v_definition) = 0
     OR position('AND deleted_at IS NULL' IN v_definition) = 0 THEN
    RAISE EXCEPTION
      '0016 mcp_create_inquiry canonical verified-owner gate missing after patch';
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
    RAISE EXCEPTION '0016 mcp_create_inquiry grant verification failed';
  END IF;
END
$verify$;
