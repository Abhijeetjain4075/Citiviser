-- Draft only. Do not run on production without review, a fresh backup and the
-- approval gate in BACKUP_RECOVERY_AUDIT_2026-12-20.md section 8.
--
-- Purpose: close the gap between production and a database rebuilt from the
-- committed migrations. Types and defaults come from the production catalog
-- (read-only query, 20 December 2026).
--
-- 10 columns exist in production but not in db/migrations.

ALTER TABLE public.audit_log
  ADD COLUMN IF NOT EXISTS entity_type text,
  ADD COLUMN IF NOT EXISTS entity_id   text;

ALTER TABLE public.blogs
  ADD COLUMN IF NOT EXISTS metadata jsonb;

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS metadata jsonb;

ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS metadata jsonb;

ALTER TABLE public.venues
  ADD COLUMN IF NOT EXISTS house_rules      jsonb,
  ADD COLUMN IF NOT EXISTS view_count       integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS metadata         jsonb,
  ADD COLUMN IF NOT EXISTS ai_enhanced      boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS ai_enhanced_at   timestamptz;

-- Extensions. Production has these; the migration chain installs none.
-- pgcrypto is required by public.consume_citiviser_mcp_rate_limit() (digest()).
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
-- supabase_vault and pg_stat_statements are provisioned by the Supabase platform.

-- Known reverse drift, do not "fix" by adding it back:
--   production has no error_logs_user_id_users_id_fk, the chain creates it.
--
-- Index drift (13 names + 9 definitions) is not patched here on purpose.
-- Reconcile it with a reviewed migration after a backup exists.
