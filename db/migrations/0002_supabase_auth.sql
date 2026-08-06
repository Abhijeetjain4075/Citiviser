-- db/migrations/0002_supabase_auth.sql
--
-- Migration: align the users table with Supabase Auth.
--
-- Background: Citiviser was using Firebase Auth as its identity
-- provider. We are migrating to Supabase Auth. The user.id column
-- was previously the Firebase Auth UID (a 28-char base64url string).
-- Supabase Auth also issues UUIDs as user IDs. To support both
-- during the transition, we add a `firebase_uid` column and a
-- `supabase_uid` column; the `id` column becomes the canonical
-- primary key.
--
-- This migration is idempotent: every ALTER uses IF NOT EXISTS,
-- and the backfill is a no-op if the rows are already populated.
--
-- We also enable Row Level Security (RLS) on the users table with
-- a permissive SELECT policy (citiviser reads user rows by ID;
-- a user can only UPDATE their own row). This is belt-and-suspenders
-- on top of the application-level auth checks in lib/auth.ts.

-- 1. Add Supabase UID column if not present
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "supabase_uid" text;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "firebase_uid" text;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "last_sign_in_at" timestamp with time zone;

-- 2. Backfill: where the existing `id` looks like a Firebase UID
--    (28 chars, base64url), copy it into firebase_uid. New rows
--    inserted via lib/supabase/mirror.ts will set supabase_uid.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'users' AND column_name = 'id'
  ) THEN
    UPDATE "users"
       SET "firebase_uid" = "id"
     WHERE "firebase_uid" IS NULL
       AND length("id") BETWEEN 20 AND 40
       AND "id" ~ '^[A-Za-z0-9_-]+$';
  END IF;
END$$;

-- 3. Indexes (CREATE INDEX IF NOT EXISTS is supported in PG 9.5+)
CREATE INDEX IF NOT EXISTS "users_supabase_uid_idx" ON "users" ("supabase_uid");
CREATE INDEX IF NOT EXISTS "users_firebase_uid_idx"  ON "users" ("firebase_uid");

-- 4. Row Level Security
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if they exist (so this migration is rerunnable)
DROP POLICY IF EXISTS "users_select_all"     ON "users";
DROP POLICY IF EXISTS "users_update_own"     ON "users";
DROP POLICY IF EXISTS "users_delete_admin"   ON "users";
DROP POLICY IF EXISTS "users_insert_service" ON "users";

-- Public SELECT — the app reads user rows by ID/email; protect the
-- PII (email, phone) with a column-level GRANT in a follow-up if you
-- need to. For now, app-level auth is the gate.
CREATE POLICY "users_select_all" ON "users"
  FOR SELECT USING (true);

-- INSERT is done by the service-role client (lib/supabase/mirror.ts)
-- which bypasses RLS. The anon role never inserts.
-- (no INSERT policy for anon)

-- UPDATE: a user can only update their own row.
CREATE POLICY "users_update_own" ON "users"
  FOR UPDATE USING (auth.uid()::text = "id" OR auth.uid()::text = "supabase_uid");

-- DELETE: only admins
CREATE POLICY "users_delete_admin" ON "users"
  FOR DELETE USING (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );
