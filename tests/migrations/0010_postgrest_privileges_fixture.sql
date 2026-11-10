-- Disposable PostgreSQL 17 fixture for migration 0010.
-- The 0007/0009 contract fixtures have already created the core tables/roles.

-- Align the disposable lead fixture with the production Drizzle schema.
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS guest_email text;

-- Migration 0005 creates this operational counter table in Production.
-- Model it as an existing table with broad browser grants before 0010, so
-- the ACL-lockdown test proves those grants are actually revoked.
CREATE TABLE public.rate_limits (
  key text PRIMARY KEY,
  count integer NOT NULL DEFAULT 0,
  reset_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;
GRANT ALL PRIVILEGES ON TABLE public.rate_limits
  TO anon, authenticated, service_role;

-- Explicitly recreate the broad grants observed in Production, including
-- table-level, column-level, view, sequence, function and future-object ACLs.
CREATE TABLE public.oauth_data_api_probe (
  id text PRIMARY KEY,
  private_payload text NOT NULL,
  guest_email text
);

CREATE VIEW public.oauth_data_api_probe_view AS
  SELECT id, private_payload, guest_email
  FROM public.oauth_data_api_probe;

CREATE MATERIALIZED VIEW public.oauth_data_api_probe_matview AS
  SELECT id, private_payload
  FROM public.oauth_data_api_probe;

CREATE SEQUENCE public.oauth_data_api_probe_seq;

CREATE FUNCTION public.oauth_data_api_probe_rpc()
RETURNS text
LANGUAGE sql
AS $function$
  SELECT 'sensitive-probe';
$function$;

-- Model Supabase's separate GraphQL entry point. It remains executable to
-- browser roles, but is SECURITY INVOKER and must lose access to the base
-- public table when migration 0010 revokes direct privileges.
CREATE SCHEMA graphql_public;
GRANT USAGE ON SCHEMA graphql_public TO anon, authenticated;
CREATE FUNCTION graphql_public.oauth_data_api_probe()
RETURNS text
LANGUAGE sql
SECURITY INVOKER
AS $function$
  SELECT private_payload
    FROM public.oauth_data_api_probe
   ORDER BY id
   LIMIT 1;
$function$;
GRANT EXECUTE ON FUNCTION graphql_public.oauth_data_api_probe()
  TO anon, authenticated;

GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public
  TO anon, authenticated;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public
  TO anon, authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public
  TO anon, authenticated;

-- Column ACLs must be removed explicitly too, not assumed to disappear with
-- table-level REVOKE.
GRANT SELECT (guest_email), UPDATE (private_payload)
  ON TABLE public.oauth_data_api_probe
  TO anon, authenticated;
GRANT SELECT (guest_email)
  ON TABLE public.leads
  TO authenticated;
GRANT SELECT (utr)
  ON TABLE public.utr_ledger
  TO authenticated;

-- Preserve the trusted server path and its future-object defaults.
GRANT SELECT ON public.users, public.venues TO service_role;
GRANT UPDATE ON public.venues TO service_role;
GRANT INSERT ON public.bookings, public.leads, public.utr_ledger TO service_role;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres
  GRANT EXECUTE ON FUNCTIONS TO PUBLIC;

-- A deliberately permissive party policy proves the restrictive deny policy
-- added by 0010 is independent of existing row-level authorization.
DROP POLICY IF EXISTS oauth_probe_party_select ON public.oauth_data_api_probe;
CREATE POLICY oauth_probe_party_select
  ON public.oauth_data_api_probe
  FOR SELECT TO authenticated
  USING (true);
