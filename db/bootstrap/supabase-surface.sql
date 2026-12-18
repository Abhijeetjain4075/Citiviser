-- db/bootstrap/supabase-surface.sql
--
-- Reproduces the slice of the Supabase platform that Citiviser's migrations
-- depend on, so the schema can be replayed on a plain PostgreSQL instance
-- (local verification, CI, or a restore drill) instead of only inside a
-- Supabase project.
--
-- What migrations actually need from the platform:
--   * roles        anon, authenticated, service_role  (RLS policy targets)
--   * auth schema  auth.uid(), auth.jwt()              (RLS predicates)
--
-- It is idempotent: running it twice changes nothing, and running it inside a
-- real Supabase project is a no-op because every object already exists.
--
-- This is a VERIFICATION surface, not an authentication system: it reads the
-- caller's JWT claims from `request.jwt.claims`, exactly like Supabase's
-- PostgREST does, and returns NULL when no claims are set.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN NOINHERIT BYPASSRLS;
  END IF;
  -- Supabase Auth invokes Custom Access Token hooks as this restricted role.
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_auth_admin') THEN
    CREATE ROLE supabase_auth_admin NOLOGIN NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticator') THEN
    CREATE ROLE authenticator LOGIN NOINHERIT;
  END IF;
END
$$;

CREATE SCHEMA IF NOT EXISTS auth;

-- auth.jwt() mirrors Supabase: the full claim set for the current request.
CREATE OR REPLACE FUNCTION auth.jwt()
RETURNS jsonb
LANGUAGE sql
STABLE
AS $fn$
  SELECT COALESCE(
           NULLIF(current_setting('request.jwt.claims', true), ''),
           '{}'
         )::jsonb
$fn$;

-- auth.uid() mirrors Supabase: the `sub` claim, or NULL when unauthenticated.
-- Declared as text because Citiviser keys users by text ids and every policy
-- compares `auth.uid()::text`; Supabase's uuid variant casts identically.
CREATE OR REPLACE FUNCTION auth.uid()
RETURNS text
LANGUAGE sql
STABLE
AS $fn$
  SELECT NULLIF(auth.jwt() ->> 'sub', '')
$fn$;

GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;

-- Supabase also installs default privileges for objects created by the
-- `postgres` role. Migration 0010 depends on that contract: it revokes the
-- browser roles (anon/authenticated) from every public relation, while
-- deliberately preserving `service_role` so the MCP Edge Function keeps its
-- server-only read path. Without these defaults the replay's own verification
-- correctly fails with "Trusted service_role privileges were unexpectedly
-- revoked" — the schema would be hardened but the MCP reader would be broken.
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
