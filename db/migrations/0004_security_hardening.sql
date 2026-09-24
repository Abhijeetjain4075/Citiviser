-- db/migrations/0004_security_hardening.sql
--
-- P1 hardening: close anon PII enumeration + slug collisions.
-- All statements idempotent.

-- ── 1. users SELECT lockdown (was USING(true)) ──────────────────────────
-- Only the row owner (by id or supabase_uid) or an admin JWT may read.
DROP POLICY IF EXISTS "users_select_all" ON "users";
CREATE POLICY "users_select_own_or_admin" ON "users"
  FOR SELECT USING (
    auth.uid()::text = "id"
    OR auth.uid()::text = "supabase_uid"
    OR (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

-- ── 2. blogs.slug uniqueness (partial, ignores soft-deleted) ────────────
CREATE UNIQUE INDEX IF NOT EXISTS "blogs_slug_unique_active"
  ON "blogs" ("slug")
  WHERE "deleted_at" IS NULL;

-- ── 3. audit_log retention helper index ─────────────────────────────────
CREATE INDEX IF NOT EXISTS "audit_log_created_idx" ON "audit_log" ("created_at" DESC);
