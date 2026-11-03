-- Disposable PostgreSQL 17 fixture for migration 0011.
DO $role$
BEGIN
  CREATE ROLE supabase_auth_admin NOLOGIN;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$role$;

GRANT USAGE ON SCHEMA public TO supabase_auth_admin;
