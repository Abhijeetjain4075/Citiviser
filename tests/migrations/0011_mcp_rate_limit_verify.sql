-- Verify fixed-window dual-bucket limits, saturation, reset and grants.
DO $verify$
DECLARE
  user_a constant text := repeat('a', 64);
  user_b constant text := repeat('b', 64);
  client_a constant text := repeat('c', 64);
  client_b constant text := repeat('d', 64);
  result record;
BEGIN
  -- The first request claims the hourly cleanup sentinel and prunes expired
  -- MCP buckets older than 24 hours before counting this request.
  INSERT INTO public.rate_limits (key,count,reset_at,updated_at)
  VALUES (
    'mcp:v1:client:' || repeat('e',64),
    9,
    pg_catalog.now() - interval '25 hours',
    pg_catalog.now()
  );

  SELECT * INTO result
    FROM public.consume_citiviser_mcp_rate_limit(
      user_a, client_a, 2, 3, 60
    );
  IF EXISTS (
    SELECT 1 FROM public.rate_limits
     WHERE key = 'mcp:v1:client:' || repeat('e',64)
  ) THEN
    RAISE EXCEPTION 'Hourly cleanup did not prune an MCP bucket expired for 24 hours';
  END IF;

  -- User A / client A: two requests are allowed; the third exceeds the
  -- per-user bucket, and a fourth remains denied without integer growth.
  IF NOT result.allowed OR result.user_remaining <> 1
     OR result.client_remaining <> 2
  THEN
    RAISE EXCEPTION 'First MCP request should be allowed: %', result;
  END IF;

  SELECT * INTO result
    FROM public.consume_citiviser_mcp_rate_limit(
      user_a, client_a, 2, 3, 60
    );
  IF NOT result.allowed OR result.user_remaining <> 0
     OR result.client_remaining <> 1
  THEN
    RAISE EXCEPTION 'Second MCP request should be allowed: %', result;
  END IF;

  SELECT * INTO result
    FROM public.consume_citiviser_mcp_rate_limit(
      user_a, client_a, 2, 3, 60
    );
  IF result.allowed OR result.user_remaining <> 0
     OR result.client_remaining <> 0
  THEN
    RAISE EXCEPTION 'Third MCP request should be denied by user bucket: %', result;
  END IF;

  SELECT * INTO result
    FROM public.consume_citiviser_mcp_rate_limit(
      user_a, client_a, 2, 3, 60
    );
  IF result.allowed OR result.user_remaining <> 0
     OR result.client_remaining <> 0
  THEN
    RAISE EXCEPTION 'Fourth MCP request should remain denied: %', result;
  END IF;

  -- A different user using the same OAuth client has a fresh user bucket,
  -- but the client-wide bucket remains exhausted.
  SELECT * INTO result
    FROM public.consume_citiviser_mcp_rate_limit(
      user_b, client_a, 2, 3, 60
    );
  IF result.allowed OR result.user_remaining <> 1
     OR result.client_remaining <> 0
  THEN
    RAISE EXCEPTION 'Client-wide limit must be shared across users: %', result;
  END IF;

  -- A second OAuth client gets an independent client bucket, while its
  -- caller identity receives its own user bucket.
  SELECT * INTO result
    FROM public.consume_citiviser_mcp_rate_limit(
      user_b, client_b, 2, 3, 60
    );
  IF NOT result.allowed OR result.user_remaining <> 0
     OR result.client_remaining <> 2
  THEN
    RAISE EXCEPTION 'New user/client pair should receive a new window: %', result;
  END IF;

  -- Expiry resets a bucket to count=1 on its next atomic upsert.
  UPDATE public.rate_limits
     SET reset_at = pg_catalog.now() - interval '1 second'
   WHERE key IN (
     'mcp:v1:user:' || user_a,
     'mcp:v1:client:' || client_a
   );
  SELECT * INTO result
    FROM public.consume_citiviser_mcp_rate_limit(
      user_a, client_a, 2, 3, 60
    );
  IF NOT result.allowed OR result.user_remaining <> 1
     OR result.client_remaining <> 2
  THEN
    RAISE EXCEPTION 'Expired MCP buckets must reset: %', result;
  END IF;

  -- Only SHA-256 digests are accepted; invalid inputs fail with SQLSTATE 22023.
  BEGIN
    PERFORM * FROM public.consume_citiviser_mcp_rate_limit(
      'raw-user-id', client_a, 2, 3, 60
    );
    RAISE EXCEPTION 'Malformed rate-limit key was accepted';
  EXCEPTION
    WHEN invalid_parameter_value THEN NULL;
  END;

  BEGIN
    PERFORM * FROM public.consume_citiviser_mcp_rate_limit(
      user_a, client_a, 0, 3, 60
    );
    RAISE EXCEPTION 'Invalid user limit was accepted';
  EXCEPTION
    WHEN invalid_parameter_value THEN NULL;
  END;
END
$verify$;

-- Call the function through the actual trusted server role. This also proves
-- the RPC does not depend on being the postgres table owner.
SET ROLE service_role;
SELECT * FROM public.consume_citiviser_mcp_rate_limit(
  repeat('e', 64), repeat('f', 64), 5, 20, 60
);
RESET ROLE;

DO $privileges$
BEGIN
  IF NOT has_function_privilege(
    'service_role',
    'public.consume_citiviser_mcp_rate_limit(text,text,integer,integer,integer)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'service_role cannot execute MCP rate-limit RPC';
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
    RAISE EXCEPTION 'Browser roles can execute MCP rate-limit RPC';
  END IF;
  IF has_table_privilege('anon','public.rate_limits','SELECT')
     OR has_table_privilege('authenticated','public.rate_limits','SELECT') THEN
    RAISE EXCEPTION 'Browser roles can inspect rate-limit counters';
  END IF;
  IF NOT has_table_privilege('service_role','public.rate_limits','SELECT')
     OR NOT has_table_privilege('service_role','public.rate_limits','INSERT')
     OR NOT has_table_privilege('service_role','public.rate_limits','UPDATE')
     OR NOT has_table_privilege('service_role','public.rate_limits','DELETE') THEN
    RAISE EXCEPTION 'service_role cannot atomically mutate rate-limit counters';
  END IF;
  IF (SELECT prosecdef FROM pg_proc WHERE oid =
      'public.consume_citiviser_mcp_rate_limit(text,text,integer,integer,integer)'::regprocedure) THEN
    RAISE EXCEPTION 'Rate-limit RPC unexpectedly runs as SECURITY DEFINER';
  END IF;
END
$privileges$;
