-- db/migrations/0003_booking_integrity.sql
--
-- Migration: business-invariant enforcement at the DATABASE level.
--
-- Contents:
--   1. Partial UNIQUE index preventing double-booking of the same
--      venue+date+slot while a booking is active. This is the hard
--      guarantee behind GLM §7 — the previous SELECT-then-INSERT check in
--      app code raced under READ COMMITTED and two concurrent requests
--      could both pass. The DB now rejects the second commit with a
--      unique violation the app maps to a friendly message.
--   2. utr_ledger.status + updated_at columns — rejected UTRs are retained
--      forever (burned) instead of deleted, preventing rejected-UTR replay.
--   3. users.preferences JSONB — storage for guest preferences migrated
--      from the legacy Firestore users/{uid} document.
--   4. Row Level Security on sensitive tables (defense-in-depth; the app
--      connects as the table owner / service role which bypasses RLS, but
--      any accidental anon/authenticated Supabase table access is now
--      constrained instead of wide open).
--
-- All statements are idempotent.

-- ── 1. Double-booking prevention ─────────────────────────────────────────────
CREATE UNIQUE INDEX IF NOT EXISTS "bookings_active_slot_unique"
  ON "bookings" ("venue_id", "event_date", "time_slot")
  WHERE "status" IN ('slot_locked', 'utr_submitted', 'confirmed')
    AND "deleted_at" IS NULL;

-- ── 2. UTR ledger lifecycle ──────────────────────────────────────────────────
ALTER TABLE "utr_ledger" ADD COLUMN IF NOT EXISTS "status" text NOT NULL DEFAULT 'held';
ALTER TABLE "utr_ledger" ADD COLUMN IF NOT EXISTS "updated_at" timestamp with time zone NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS "utr_ledger_status_idx" ON "utr_ledger" ("status");

-- ── 3. Guest preferences (migrated from Firestore users doc) ─────────────────
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "preferences" jsonb;

-- ── 4. Row Level Security (defense-in-depth) ─────────────────────────────────
-- The Next.js server connects to Postgres as the connection user (owner /
-- service role), which bypasses RLS. The Supabase browser client only talks
-- to Auth — but if an anon/authenticated role ever gains table access, these
-- policies confine it to the user's own rows.

-- notifications: a user sees/maintains only their own.
ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "notifications_select_own" ON "notifications";
DROP POLICY IF EXISTS "notifications_update_own" ON "notifications";
CREATE POLICY "notifications_select_own" ON "notifications"
  FOR SELECT USING (auth.uid()::text = "uid");
CREATE POLICY "notifications_update_own" ON "notifications"
  FOR UPDATE USING (auth.uid()::text = "uid") WITH CHECK (auth.uid()::text = "uid");

-- leads: guest sees own, owner sees own; inserts/updates happen server-side.
ALTER TABLE "leads" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "leads_select_party" ON "leads";
CREATE POLICY "leads_select_party" ON "leads"
  FOR SELECT USING (auth.uid()::text = "guest_uid" OR auth.uid()::text = "owner_uid");

-- bookings: guest or venue owner only.
ALTER TABLE "bookings" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "bookings_select_party" ON "bookings";
CREATE POLICY "bookings_select_party" ON "bookings"
  FOR SELECT USING (auth.uid()::text = "guest_uid" OR auth.uid()::text = "owner_uid");

-- utr_ledger: strictly server-side — no anon/authenticated policy at all.
ALTER TABLE "utr_ledger" ENABLE ROW LEVEL SECURITY;

-- audit_log: append-only, no client access.
ALTER TABLE "audit_log" ENABLE ROW LEVEL SECURITY;

-- moderation_logs: no client access.
ALTER TABLE "moderation_logs" ENABLE ROW LEVEL SECURITY;

-- error_logs: no client access (writes go through the rate-limited API route
-- which uses the server DB connection).
ALTER TABLE "error_logs" ENABLE ROW LEVEL SECURITY;

-- blogs: public read of published, non-deleted rows only.
ALTER TABLE "blogs" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "blogs_select_published" ON "blogs";
CREATE POLICY "blogs_select_published" ON "blogs"
  FOR SELECT USING ("status" = 'published' AND "deleted_at" IS NULL);

-- venues: public read of published/unclaimed, non-deleted rows.
ALTER TABLE "venues" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "venues_select_public" ON "venues";
CREATE POLICY "venues_select_public" ON "venues"
  FOR SELECT USING (
    "deleted_at" IS NULL
    AND ("status" = 'published' OR "status" = 'unclaimed')
  );
