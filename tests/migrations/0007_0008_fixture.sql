-- Disposable PostgreSQL fixture for migrations 0007 and 0008.
-- This runs only inside the GitHub Actions PostgreSQL service container.

CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;

-- Model the broad postgres-owner defaults observed in Production. Migration
-- 0010 must remove browser-role defaults while preserving service_role.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;

CREATE TABLE public.users (
  id text PRIMARY KEY,
  role text,
  is_admin boolean,
  is_host boolean,
  kyc_doc_url text,
  supabase_uid text
);

CREATE TABLE public.venues (
  id text PRIMARY KEY,
  owner_uid text,
  owner_email text,
  owner_phone text,
  host_upi_id text
);

CREATE TABLE public.leads (
  id text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

-- Start from intentionally broad, unsafe client grants to prove migration 0007
-- removes both table-level and column-level privileges for the browser roles.
GRANT ALL PRIVILEGES ON TABLE public.users, public.venues TO anon, authenticated;
GRANT UPDATE (role, is_admin, is_host, kyc_doc_url, supabase_uid)
  ON TABLE public.users TO authenticated;
GRANT SELECT (owner_uid, owner_email, owner_phone, host_upi_id)
  ON TABLE public.venues TO anon, authenticated;

-- The server-side service role must remain trusted after hardening.
GRANT ALL PRIVILEGES ON TABLE public.users, public.venues TO service_role;
