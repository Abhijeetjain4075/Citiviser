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
WITH ranked AS (
  SELECT id, slug,
         row_number() OVER (
           PARTITION BY slug
           ORDER BY published_at DESC NULLS LAST, updated_at DESC NULLS LAST, id
         ) AS rn
  FROM public.blogs
  WHERE deleted_at IS NULL
),
renames AS (
  SELECT id, slug || '-' || rn AS new_slug
  FROM ranked
  WHERE rn > 1
)
UPDATE public.blogs b
SET slug = r.new_slug, updated_at = now()
FROM renames r
WHERE b.id = r.id;

CREATE UNIQUE INDEX IF NOT EXISTS "blogs_slug_unique_active"
  ON "blogs" ("slug")
  WHERE "deleted_at" IS NULL;

-- ── 3. audit_log retention helper index ─────────────────────────────────
CREATE INDEX IF NOT EXISTS "audit_log_created_idx" ON "audit_log" ("created_at" DESC);
