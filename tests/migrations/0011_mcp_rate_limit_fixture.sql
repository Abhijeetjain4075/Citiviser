-- Disposable PostgreSQL 17 fixture for MCP rate-limit RPC migration 0011.
-- Supabase's service_role is BYPASSRLS; model that server-role contract here.
ALTER ROLE service_role BYPASSRLS;
GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.rate_limits TO service_role;
