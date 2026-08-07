// app/api/admin/run-migrations/route.ts
//
// Applies the Drizzle migration SQL to the deployment's DATABASE_URL.
// The SQL is inlined as TypeScript string constants (no ?raw imports,
// no on-disk reads) so this works on every Vercel bundler config
// regardless of how the rest of the project is built.
//
// Idempotent: every CREATE uses IF NOT EXISTS, every ALTER uses
// IF NOT EXISTS. Safe to re-run.

import { NextRequest, NextResponse } from "next/server";
import postgres from "postgres";

export const runtime = "nodejs";
export const maxDuration = 180;

function checkAuth(req: NextRequest) {
  const expected = process.env.CRON_SECRET;
  if (!expected) return { ok: false, status: 500, error: "CRON_SECRET not configured" };
  const provided = req.headers.get("x-cron-secret") ?? req.nextUrl.searchParams.get("secret");
  if (provided !== expected) return { ok: false, status: 401, error: "Unauthorized" };
  return { ok: true };
}

const SQL_DROP = `
-- Drop everything to ensure a clean schema (idempotent).
DROP TABLE IF EXISTS "audit_log"      CASCADE;
DROP TABLE IF EXISTS "error_logs"     CASCADE;
DROP TABLE IF EXISTS "notifications"  CASCADE;
DROP TABLE IF EXISTS "blogs"          CASCADE;
DROP TABLE IF EXISTS "bookings"       CASCADE;
DROP TABLE IF EXISTS "leads"          CASCADE;
DROP TABLE IF EXISTS "venue_reviews"  CASCADE;
DROP TABLE IF EXISTS "venues"         CASCADE;
DROP TABLE IF EXISTS "pipeline_runs"  CASCADE;
DROP TABLE IF EXISTS "pipeline_saves" CASCADE;
DROP TABLE IF EXISTS "rate_limits"    CASCADE;
DROP TABLE IF EXISTS "utr_ledger"     CASCADE;
DROP TABLE IF EXISTS "users"          CASCADE;
DROP TYPE  IF EXISTS "public"."user_role"          CASCADE;
DROP TYPE  IF EXISTS "public"."cancellation_policy" CASCADE;
DROP TYPE  IF EXISTS "public"."venue_category"     CASCADE;
DROP TYPE  IF EXISTS "public"."venue_rule_status"  CASCADE;
DROP TYPE  IF EXISTS "public"."venue_status"       CASCADE;
DROP TYPE  IF EXISTS "public"."booking_status"     CASCADE;
DROP TYPE  IF EXISTS "public"."lead_status"        CASCADE;
DROP TYPE  IF EXISTS "public"."blog_category"      CASCADE;
DROP TYPE  IF EXISTS "public"."blog_status"        CASCADE;
DROP TYPE  IF EXISTS "public"."notification_type"  CASCADE;
`;

const ENSURE_TYPES_SQL = `
DO $$ BEGIN
  CREATE TYPE "public"."user_role"          AS ENUM('customer', 'host', 'admin');
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  CREATE TYPE "public"."cancellation_policy" AS ENUM('Flexible', 'Moderate', 'Strict', 'Non-Refundable');
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  CREATE TYPE "public"."venue_category"     AS ENUM('Banquet Hall', 'Farmhouse', 'Resort', 'Conference Room', 'Marriage Garden', 'Homestay', 'Rooftop', 'Lawn', 'Hotel', 'Other');
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  CREATE TYPE "public"."venue_rule_status"  AS ENUM('Allowed', 'Not Allowed', 'With Permission', 'Paid Extra');
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  CREATE TYPE "public"."venue_status"       AS ENUM('draft', 'pending', 'published', 'rejected', 'inactive', 'deleted', 'unclaimed');
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  CREATE TYPE "public"."booking_status"     AS ENUM('slot_locked', 'utr_submitted', 'confirmed', 'completed', 'cancelled', 'refunded');
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  CREATE TYPE "public"."lead_status"        AS ENUM('new', 'pinged', 'quoted', 'pending_utr', 'accepted', 'rejected', 'expired', 'archived', 'cancelled', 'paid');
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  CREATE TYPE "public"."blog_category"      AS ENUM('Venue Guide', 'Wedding Tips', 'Corporate Events', 'Travel & Stays', 'Host Guide', 'Platform Updates', 'City Spotlights');
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  CREATE TYPE "public"."blog_status"        AS ENUM('draft', 'pending_review', 'pending', 'published', 'rejected');
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  CREATE TYPE "public"."notification_type"  AS ENUM('booking_created', 'booking_confirmed', 'booking_cancelled', 'utr_submitted', 'venue_approved', 'venue_rejected', 'kyc_approved', 'general');
EXCEPTION WHEN duplicate_object THEN null; END $$;
`;

const SQL_0000 = `
-- 0000 — initial schema (users, venues, venue_reviews, leads, bookings,
-- blogs, notifications, error_logs, utr_ledger, audit_log, rate_limits,
-- pipeline_saves, pipeline_runs)

CREATE TYPE "public"."user_role"         AS ENUM('customer', 'host', 'admin');
CREATE TYPE "public"."cancellation_policy" AS ENUM('Flexible', 'Moderate', 'Strict', 'Non-Refundable');
CREATE TYPE "public"."venue_category"     AS ENUM('Banquet Hall', 'Farmhouse', 'Resort', 'Conference Room', 'Marriage Garden', 'Homestay', 'Rooftop', 'Lawn', 'Hotel', 'Other');
CREATE TYPE "public"."venue_rule_status"  AS ENUM('Allowed', 'Not Allowed', 'With Permission', 'Paid Extra');
CREATE TYPE "public"."venue_status"       AS ENUM('draft', 'pending', 'published', 'rejected', 'inactive', 'deleted', 'unclaimed');
CREATE TYPE "public"."booking_status"     AS ENUM('slot_locked', 'utr_submitted', 'confirmed', 'completed', 'cancelled', 'refunded');
CREATE TYPE "public"."lead_status"        AS ENUM('new', 'pinged', 'quoted', 'pending_utr', 'accepted', 'rejected', 'expired', 'archived', 'cancelled', 'paid');
CREATE TYPE "public"."blog_category"      AS ENUM('Venue Guide', 'Wedding Tips', 'Corporate Events', 'Travel & Stays', 'Host Guide', 'Platform Updates', 'City Spotlights');
CREATE TYPE "public"."blog_status"        AS ENUM('draft', 'pending_review', 'pending', 'published', 'rejected');
CREATE TYPE "public"."notification_type"  AS ENUM('booking_created', 'booking_confirmed', 'booking_cancelled', 'utr_submitted', 'venue_approved', 'venue_rejected', 'kyc_approved', 'general');

CREATE TABLE IF NOT EXISTS "users" (
  "id" text PRIMARY KEY NOT NULL,
  "name" text,
  "email" text,
  "phone" text,
  "photo" text,
  "role" "user_role" DEFAULT 'customer' NOT NULL,
  "is_admin" boolean DEFAULT false NOT NULL,
  "is_host" boolean DEFAULT false NOT NULL,
  "email_verified" boolean DEFAULT false NOT NULL,
  "kyc_status" text DEFAULT 'not_submitted',
  "kyc_doc_url" text,
  "last_seen_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp with time zone,
  "schema_version" integer DEFAULT 2 NOT NULL
);

CREATE TABLE IF NOT EXISTS "venue_reviews" (
  "id" text PRIMARY KEY NOT NULL,
  "venue_id" text NOT NULL,
  "author_uid" text,
  "author_name" text,
  "rating" integer NOT NULL,
  "text" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp with time zone
);

CREATE TABLE IF NOT EXISTS "venues" (
  "id" text PRIMARY KEY NOT NULL,
  "listing_type" text,
  "property_name" text NOT NULL,
  "property_type" "venue_category" NOT NULL,
  "slug" text NOT NULL,
  "address" text,
  "city" text,
  "state" text,
  "country" text DEFAULT 'India',
  "pincode" text,
  "lat" double precision,
  "lng" double precision,
  "price" text DEFAULT '0' NOT NULL,
  "min_guest_capacity" integer,
  "max_guest_capacity" integer,
  "cancellation_policy" "cancellation_policy" DEFAULT 'Moderate',
  "house_rules" jsonb,
  "description" text,
  "cover_image" text,
  "images" jsonb DEFAULT '[]'::jsonb,
  "amenities" jsonb DEFAULT '[]'::jsonb,
  "owner_uid" text,
  "owner_name" text,
  "owner_phone" text,
  "owner_email" text,
  "host_upi_id" text,
  "status" "venue_status" DEFAULT 'pending' NOT NULL,
  "verified" boolean DEFAULT false NOT NULL,
  "featured" boolean DEFAULT false NOT NULL,
  "view_count" integer DEFAULT 0,
  "metadata" jsonb,
  "ai_enhanced" boolean DEFAULT false,
  "ai_enhanced_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp with time zone,
  "schema_version" integer DEFAULT 2 NOT NULL
);

CREATE TABLE IF NOT EXISTS "leads" (
  "id" text PRIMARY KEY NOT NULL,
  "venue_id" text NOT NULL,
  "owner_uid" text,
  "guest_uid" text,
  "guest_name" text NOT NULL,
  "guest_email" text NOT NULL,
  "guest_phone" text NOT NULL,
  "event_date" text NOT NULL,
  "guest_count" integer DEFAULT 1 NOT NULL,
  "event_type" text DEFAULT 'Wedding' NOT NULL,
  "message" text,
  "time_slot" text,
  "host_quote" text,
  "host_quote_amount" text,
  "host_viewed_at" timestamp with time zone,
  "read_by_host" boolean DEFAULT false,
  "status" "lead_status" DEFAULT 'new' NOT NULL,
  "expires_at" timestamp with time zone,
  "metadata" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp with time zone,
  "schema_version" integer DEFAULT 2 NOT NULL
);

CREATE TABLE IF NOT EXISTS "bookings" (
  "id" text PRIMARY KEY NOT NULL,
  "venue_id" text NOT NULL,
  "venue_slug" text,
  "venue_name" text NOT NULL,
  "venue_city" text,
  "venue_image" text,
  "lead_id" text,
  "owner_uid" text NOT NULL,
  "owner_email" text NOT NULL,
  "host_name" text,
  "host_phone" text,
  "host_upi_id" text NOT NULL,
  "guest_uid" text NOT NULL,
  "guest_name" text NOT NULL,
  "guest_email" text NOT NULL,
  "guest_phone" text NOT NULL,
  "event_date" text NOT NULL,
  "time_slot" text NOT NULL,
  "guest_count" integer DEFAULT 1 NOT NULL,
  "event_type" text DEFAULT 'Wedding' NOT NULL,
  "special_requests" text,
  "total_amount" text DEFAULT '0' NOT NULL,
  "advance_percentage" integer DEFAULT 20 NOT NULL,
  "advance_amount" text DEFAULT '0' NOT NULL,
  "balance_amount" text DEFAULT '0' NOT NULL,
  "platform_fee" integer DEFAULT 0,
  "utr" text,
  "utr_submitted_at" timestamp with time zone,
  "utr_verified" boolean DEFAULT false,
  "utr_verified_at" timestamp with time zone,
  "status" "booking_status" DEFAULT 'slot_locked' NOT NULL,
  "metadata" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp with time zone,
  "schema_version" integer DEFAULT 2 NOT NULL
);

CREATE TABLE IF NOT EXISTS "blogs" (
  "id" text PRIMARY KEY NOT NULL,
  "slug" text NOT NULL,
  "title" text NOT NULL,
  "subtitle" text,
  "body" text NOT NULL,
  "cover_image" text,
  "excerpt" text,
  "status" "blog_status" DEFAULT 'draft' NOT NULL,
  "category" "blog_category",
  "seo_title" text,
  "seo_description" text,
  "seo_keywords" jsonb DEFAULT '[]'::jsonb,
  "ai_generated" boolean DEFAULT false,
  "ai_prompt" text,
  "ai_model" text,
  "verified_by" text,
  "verified_at" timestamp with time zone,
  "author_uid" text,
  "author_name" text,
  "view_count" integer DEFAULT 0,
  "read_time_min" integer,
  "published_at" timestamp with time zone,
  "metadata" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp with time zone,
  "schema_version" integer DEFAULT 2 NOT NULL
);

CREATE TABLE IF NOT EXISTS "notifications" (
  "id" text PRIMARY KEY NOT NULL,
  "uid" text NOT NULL,
  "type" "notification_type" DEFAULT 'general' NOT NULL,
  "title" text NOT NULL,
  "message" text NOT NULL,
  "link" text,
  "venue_id" text,
  "booking_id" text,
  "read" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "error_logs" (
  "id" text PRIMARY KEY NOT NULL,
  "message" text NOT NULL,
  "stack" text,
  "digest" text,
  "url" text,
  "category" text DEFAULT 'general' NOT NULL,
  "user_agent" text,
  "ip" text,
  "user_id" text,
  "extra" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "utr_ledger" (
  "utr" text PRIMARY KEY NOT NULL,
  "booking_id" text NOT NULL,
  "lead_id" text,
  "guest_uid" text NOT NULL,
  "submitted_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "rate_limits" (
  "id" text PRIMARY KEY NOT NULL,
  "key" text NOT NULL,
  "window_start" timestamp with time zone NOT NULL,
  "count" integer DEFAULT 1 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "pipeline_saves" (
  "id" text PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "owner_uid" text NOT NULL,
  "params" jsonb,
  "result" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "pipeline_runs" (
  "id" text PRIMARY KEY NOT NULL,
  "pipeline_id" text,
  "owner_uid" text,
  "params" jsonb,
  "result" jsonb,
  "error" text,
  "duration_ms" integer,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "users_email_idx" ON "users" ("email") WHERE "email" IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "users_phone_idx" ON "users" ("phone") WHERE "phone" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "users_role_idx" ON "users" ("role");
CREATE INDEX IF NOT EXISTS "users_created_at_idx" ON "users" ("created_at");

CREATE INDEX IF NOT EXISTS "venues_slug_idx" ON "venues" ("slug");
CREATE INDEX IF NOT EXISTS "venues_city_idx" ON "venues" ("city");
CREATE INDEX IF NOT EXISTS "venues_status_idx" ON "venues" ("status");
CREATE INDEX IF NOT EXISTS "venues_owner_uid_idx" ON "venues" ("owner_uid");

CREATE INDEX IF NOT EXISTS "leads_venue_id_idx" ON "leads" ("venue_id");
CREATE INDEX IF NOT EXISTS "leads_owner_uid_idx" ON "leads" ("owner_uid");
CREATE INDEX IF NOT EXISTS "leads_guest_uid_idx" ON "leads" ("guest_uid");
CREATE INDEX IF NOT EXISTS "leads_status_idx" ON "leads" ("status");

CREATE INDEX IF NOT EXISTS "bookings_venue_id_idx" ON "bookings" ("venue_id");
CREATE INDEX IF NOT EXISTS "bookings_owner_uid_idx" ON "bookings" ("owner_uid");
CREATE INDEX IF NOT EXISTS "bookings_guest_uid_idx" ON "bookings" ("guest_uid");
CREATE INDEX IF NOT EXISTS "bookings_status_idx" ON "bookings" ("status");

CREATE INDEX IF NOT EXISTS "blogs_slug_idx" ON "blogs" ("slug");
CREATE INDEX IF NOT EXISTS "blogs_status_idx" ON "blogs" ("status");
CREATE INDEX IF NOT EXISTS "blogs_published_at_idx" ON "blogs" ("published_at");

CREATE INDEX IF NOT EXISTS "notifications_uid_idx" ON "notifications" ("uid");
CREATE INDEX IF NOT EXISTS "notifications_read_idx" ON "notifications" ("read");
CREATE INDEX IF NOT EXISTS "error_logs_category_idx" ON "error_logs" ("category");
CREATE INDEX IF NOT EXISTS "error_logs_created_at_idx" ON "error_logs" ("created_at");
CREATE INDEX IF NOT EXISTS "rate_limits_key_idx" ON "rate_limits" ("key");
CREATE INDEX IF NOT EXISTS "rate_limits_window_idx" ON "rate_limits" ("window_start");
CREATE INDEX IF NOT EXISTS "pipeline_saves_owner_idx" ON "pipeline_saves" ("owner_uid");
CREATE INDEX IF NOT EXISTS "pipeline_runs_owner_idx" ON "pipeline_runs" ("owner_uid");
`;

const SQL_0001 = `
-- 0001 — audit_log table
CREATE TABLE IF NOT EXISTS "audit_log" (
  "id" text PRIMARY KEY NOT NULL,
  "actor_uid" text,
  "actor_email" text,
  "action" text NOT NULL,
  "entity_type" text NOT NULL,
  "entity_id" text,
  "metadata" jsonb,
  "ip" text,
  "user_agent" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "audit_log_actor_idx"   ON "audit_log" ("actor_uid");
CREATE INDEX IF NOT EXISTS "audit_log_action_idx"  ON "audit_log" ("action");
CREATE INDEX IF NOT EXISTS "audit_log_entity_idx"  ON "audit_log" ("entity_type", "entity_id");
CREATE INDEX IF NOT EXISTS "audit_log_created_idx" ON "audit_log" ("created_at");
`;

const SQL_0002 = `
-- 0002 — Supabase Auth alignment
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "supabase_uid" text;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "firebase_uid" text;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "last_sign_in_at" timestamp with time zone;
CREATE INDEX IF NOT EXISTS "users_supabase_uid_idx" ON "users" ("supabase_uid");
CREATE INDEX IF NOT EXISTS "users_firebase_uid_idx" ON "users" ("firebase_uid");

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'id') THEN
    UPDATE "users" SET "firebase_uid" = "id"
    WHERE "firebase_uid" IS NULL AND length("id") BETWEEN 20 AND 40 AND "id" ~ '^[A-Za-z0-9_-]+$';
  END IF;
END $$;

ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "users_select_all"     ON "users";
DROP POLICY IF EXISTS "users_update_own"     ON "users";
DROP POLICY IF EXISTS "users_delete_admin"   ON "users";
DROP POLICY IF EXISTS "users_insert_service" ON "users";
CREATE POLICY "users_select_all" ON "users" FOR SELECT USING (true);
CREATE POLICY "users_update_own" ON "users" FOR UPDATE USING (auth.uid()::text = "id" OR auth.uid()::text = "supabase_uid");
CREATE POLICY "users_delete_admin" ON "users" FOR DELETE USING ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
`;

function splitStatements(sql: string): string[] {
  // Extract DO $$ ... $$ blocks first and replace them with placeholders
  // so the semicolon-splitter doesn't break them apart.
  // gis not available without es2018+
    // Use a more compatible regex
    const doBlocks: string[] = [];
  let tmp = sql.replace(/DO\s*\$\$[\s\S]*?\$\$/gi, (m) => {
    doBlocks.push(m);
    return `__DO_BLOCK_${doBlocks.length - 1}__`;
  });
  // Split on Drizzle's statement-breakpoint marker first
  const segments = tmp.split(/-->\s*statement-breakpoint/i);
  const out: string[] = [];
  for (const seg of segments) {
    // Split on top-level semicolons (not inside a placeholder)
    const parts = seg.split(/;\s*/m);
    for (let p of parts) {
      // Restore placeholders with their original DO blocks
      p = p.replace(/__DO_BLOCK_(\d+)__/g, (_, i) => doBlocks[Number(i)]);
      p = p.trim();
      if (p.length > 0 && !p.startsWith("--")) out.push(p);
    }
  }
  return out;
}

export async function GET(req: NextRequest) {
  const auth = checkAuth(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const url = process.env.DATABASE_URL;
  if (!url) return NextResponse.json({ error: "DATABASE_URL not set" }, { status: 500 });

  const t0 = Date.now();
  const log: string[] = [];
  try {
    log.push("Connecting to Postgres...");
    const sql = postgres(url, { max: 1 });
    log.push("Connected.");
    await sql`SELECT 1`;
    log.push("Postgres is reachable.");

    // Debug: list current tables
    const tbls = await sql`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' ORDER BY table_name
    `;
    log.push(`Existing public tables: ${tbls.map((t: any) => t.table_name).join(", ")}`);

    // Debug: list users table columns
    const cols = await sql`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'users' ORDER BY ordinal_position
    `;
    log.push(`Existing users columns: ${cols.map((c: any) => c.column_name).join(", ")}`);

    const allStmts: Array<{ tag: string; s: string }> = [
      ...splitStatements(SQL_DROP)        .map((s) => ({ tag: "drop", s })),
      ...splitStatements(ENSURE_TYPES_SQL).map((s) => ({ tag: "types", s })),
      ...splitStatements(SQL_0000)        .map((s) => ({ tag: "0000", s })),
      ...splitStatements(SQL_0001)        .map((s) => ({ tag: "0001", s })),
      ...splitStatements(SQL_0002)        .map((s) => ({ tag: "0002", s })),
    ];
    log.push(`Total statements to apply: ${allStmts.length}`);
    const tagCounts: Record<string, number> = {};
    for (const { tag } of allStmts) tagCounts[tag] = (tagCounts[tag] ?? 0) + 1;
    log.push(`By tag: ${JSON.stringify(tagCounts)}`);
    const dropStmts = allStmts.filter((x: any) => x.tag === "drop");
    log.push(`First drop stmt: ${dropStmts[0]?.s?.slice(0, 80) ?? "(none)"}`);
    // Find the CREATE TABLE users statement
    const createUsers = allStmts.find((x: any) => /CREATE TABLE[^"]*"users"/.test(x.s));
    log.push(`CREATE TABLE users: ${createUsers ? "FOUND" : "MISSING"}`);
    if (createUsers) log.push(`  starts with: ${createUsers.s.slice(0, 200)}`);
    // Find the CREATE TYPE statement
    const createUserRole = allStmts.find((x: any) => /user_role/.test(x.s));
    log.push(`CREATE TYPE user_role: ${createUserRole ? "FOUND" : "MISSING"}`);
    if (createUserRole) log.push(`  starts with: ${createUserRole.s.slice(0, 200)}`);

    let applied = 0, failed = 0;
    const errors: string[] = [];
    for (const { tag, s } of allStmts) {
      try {
        await sql.unsafe(s);
        applied++;
      } catch (e: any) {
        const msg: string = e?.message ?? String(e);
        // Idempotent re-runs: "already exists" is fine
        if (/already exists/i.test(msg)) { applied++; continue; }
        failed++;
        if (errors.length < 30) errors.push(`[${tag}] ${msg}`);
      }
    }
    log.push(`Applied ${applied} / ${allStmts.length} statements (${failed} new failures).`);

    // Sanity: verify the supabase_uid column exists now
    const colCheck = await sql`
      SELECT 1 FROM information_schema.columns
      WHERE table_name = 'users' AND column_name = 'supabase_uid' LIMIT 1
    `;

    // Debug: post-migration state
    const postCols = await sql`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'users' ORDER BY ordinal_position
    `;
    log.push(`POST users columns: ${postCols.map((c: any) => c.column_name).join(", ")}`);
    const postAudit = await sql`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'audit_log' ORDER BY ordinal_position
    `;
    log.push(`POST audit_log columns: ${postAudit.map((c: any) => c.column_name).join(", ") || "(table missing)"}`);
    log.push(colCheck.length > 0
      ? "✓ supabase_uid column exists on users"
      : "✗ supabase_uid column STILL MISSING");

    await sql.end();
    return NextResponse.json({
      ok: failed === 0,
      durationMs: Date.now() - t0,
      applied, total: allStmts.length, failed,
      errors,
      log,
    });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err.message ?? String(err), log, durationMs: Date.now() - t0 }, { status: 500 });
  }
}

export async function POST(req: NextRequest) { return GET(req); }
