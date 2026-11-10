-- 0011_mcp_rate_limits.sql
--
-- Atomic, distributed MCP tool rate limits backed by the existing PostgreSQL
-- rate_limits table. The Edge Function passes SHA-256 digests only; raw user
-- and OAuth client identifiers never enter this table.
--
-- Both counters are updated in one SQL function call/transaction:
--   1. one bucket per (Auth user, MCP tool), to stop one user bypassing limits
--      by creating or switching OAuth clients;
--   2. one bucket per (OAuth client, MCP tool), to cap a shared client.
--
-- The function is SECURITY INVOKER and is callable only by service_role.
-- Browser roles must not call this RPC or inspect the counter table. The
-- trusted server role already has BYPASSRLS; no service credential is sent
-- to ChatGPT or to the browser.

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
  cleanup_sentinel text;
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

  -- Cleanup is opportunistic and must not serialize normal MCP traffic.
  -- A non-blocking transaction advisory lock elects at most one concurrent
  -- request to inspect/update the hourly sentinel. Contending requests skip
  -- cleanup immediately instead of waiting on one globally hot counter row.
  IF pg_catalog.pg_try_advisory_xact_lock(74113984620260411::bigint) THEN
    INSERT INTO public.rate_limits AS cleanup_window (
      key,
      count,
      reset_at,
      updated_at
    )
    VALUES (
      'mcp:v1:cleanup',
      1,
      pg_catalog.now() + interval '1 hour',
      pg_catalog.now()
    )
    ON CONFLICT (key) DO UPDATE
      SET count = 1,
          reset_at = pg_catalog.now() + interval '1 hour',
          updated_at = pg_catalog.now()
      WHERE cleanup_window.reset_at <= pg_catalog.now()
    RETURNING cleanup_window.key INTO cleanup_sentinel;

    IF FOUND THEN
      DELETE FROM public.rate_limits
       WHERE key LIKE 'mcp:v1:%'
         AND key <> 'mcp:v1:cleanup'
         AND reset_at < pg_catalog.now() - interval '24 hours';
    END IF;
  END IF;

  INSERT INTO public.rate_limits AS current_window (
    key,
    count,
    reset_at,
    updated_at
  )
  VALUES (
    'mcp:v1:user:' || p_user_key_hash,
    1,
    pg_catalog.now() + pg_catalog.make_interval(secs => p_window_seconds::double precision),
    pg_catalog.now()
  )
  ON CONFLICT (key) DO UPDATE
    SET count = CASE
          WHEN current_window.reset_at <= pg_catalog.now() THEN 1
          WHEN current_window.count < p_user_limit + 1 THEN current_window.count + 1
          ELSE current_window.count
        END,
        reset_at = CASE
          WHEN current_window.reset_at <= pg_catalog.now()
            THEN pg_catalog.now() + pg_catalog.make_interval(secs => p_window_seconds::double precision)
          ELSE current_window.reset_at
        END,
        updated_at = pg_catalog.now()
  RETURNING current_window.count, current_window.reset_at
    INTO user_count, user_reset;

  INSERT INTO public.rate_limits AS current_window (
    key,
    count,
    reset_at,
    updated_at
  )
  VALUES (
    'mcp:v1:client:' || p_client_key_hash,
    1,
    pg_catalog.now() + pg_catalog.make_interval(secs => p_window_seconds::double precision),
    pg_catalog.now()
  )
  ON CONFLICT (key) DO UPDATE
    SET count = CASE
          WHEN current_window.reset_at <= pg_catalog.now() THEN 1
          WHEN current_window.count < p_client_limit + 1 THEN current_window.count + 1
          ELSE current_window.count
        END,
        reset_at = CASE
          WHEN current_window.reset_at <= pg_catalog.now()
            THEN pg_catalog.now() + pg_catalog.make_interval(secs => p_window_seconds::double precision)
          ELSE current_window.reset_at
        END,
        updated_at = pg_catalog.now()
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

-- The RPC is a server-only capability. Do not grant execution to PUBLIC,
-- anon or authenticated, and do not expose a service credential to MCP users.
REVOKE ALL ON FUNCTION public.consume_citiviser_mcp_rate_limit(
  text, text, integer, integer, integer
) FROM PUBLIC, anon, authenticated;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.rate_limits TO service_role;
GRANT EXECUTE ON FUNCTION public.consume_citiviser_mcp_rate_limit(
  text, text, integer, integer, integer
) TO service_role;

COMMENT ON FUNCTION public.consume_citiviser_mcp_rate_limit(
  text, text, integer, integer, integer
) IS
  'Atomic dual-bucket fixed-window limiter for Citiviser MCP. Accepts SHA-256 digests only; service_role only.';

DO $verify$
BEGIN
  IF NOT has_function_privilege(
    'service_role',
    'public.consume_citiviser_mcp_rate_limit(text,text,integer,integer,integer)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'service_role cannot execute the MCP rate-limit RPC';
  END IF;

  IF has_function_privilege(
    'anon',
    'public.consume_citiviser_mcp_rate_limit(text,text,integer,integer,integer)',
    'EXECUTE'
  ) OR has_function_privilege(
    'authenticated',
    'public.consume_citiviser_mcp_rate_limit(text,text,integer,integer,integer)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'Browser roles can execute the MCP rate-limit RPC';
  END IF;

  IF has_table_privilege('service_role', 'public.rate_limits', 'SELECT') IS FALSE
     OR has_table_privilege('service_role', 'public.rate_limits', 'INSERT') IS FALSE
     OR has_table_privilege('service_role', 'public.rate_limits', 'UPDATE') IS FALSE
     OR has_table_privilege('service_role', 'public.rate_limits', 'DELETE') IS FALSE
  THEN
    RAISE EXCEPTION 'service_role lacks required rate_limits table privileges';
  END IF;

  IF has_table_privilege('anon', 'public.rate_limits', 'SELECT')
     OR has_table_privilege('authenticated', 'public.rate_limits', 'SELECT')
  THEN
    RAISE EXCEPTION 'Browser roles must not read the MCP rate-limit counter table';
  END IF;

  IF NOT COALESCE(
    (SELECT rolbypassrls FROM pg_roles WHERE rolname = 'service_role'),
    false
  ) THEN
    RAISE EXCEPTION 'service_role must bypass RLS for the server-only MCP rate-limit counter';
  END IF;

  IF (
    SELECT prosecdef
      FROM pg_proc
     WHERE oid = 'public.consume_citiviser_mcp_rate_limit(text,text,integer,integer,integer)'::regprocedure
  ) THEN
    RAISE EXCEPTION 'MCP rate-limit RPC must remain SECURITY INVOKER';
  END IF;
END
$verify$;
