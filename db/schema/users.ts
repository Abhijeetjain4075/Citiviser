// db/schema/users.ts — Users table
//
// Maps directly to Supabase Auth users. The `id` column is the canonical
// application identity, with Supabase UID linkage retained for migration
// compatibility. Profile data is stored in Postgres for SQL queries and joins.

import {
  pgTable,
  text,
  timestamp,
  boolean,
  integer,
  jsonb,
  index,
  uniqueIndex,
  pgEnum,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const userRoleEnum = pgEnum("user_role", ["customer", "host", "admin"]);

export const users = pgTable(
  "users",
  {
    // Supabase Auth UID — primary key
    id:           text("id").primaryKey(),

    // Profile
    name:         text("name"),
    email:        text("email"),
    phone:        text("phone"),
    photo:        text("photo"),

    // Authorization
    role:         userRoleEnum("role").notNull().default("customer"),
    isAdmin:      boolean("is_admin").notNull().default(false),
    isHost:       boolean("is_host").notNull().default(false),
    emailVerified: boolean("email_verified").notNull().default(false),

    // KYC (for hosts)
    kycStatus:    text("kyc_status").default("not_submitted"),
    kycDocUrl:    text("kyc_doc_url"),

    // Audit
    lastSeenAt:   timestamp("last_seen_at", { withTimezone: true }),
    createdAt:    timestamp("created_at",  { withTimezone: true }).notNull().defaultNow(),
    updatedAt:    timestamp("updated_at",  { withTimezone: true }).notNull().defaultNow(),
    deletedAt:    timestamp("deleted_at",  { withTimezone: true }),
    schemaVersion: integer("schema_version").notNull().default(2),

    // Supabase Auth linkage retained for a reviewed one-to-one identity
    // crosswalk. Never backfill by email equality; see the identity runbook.
    supabaseUid:  text("supabase_uid"),
    firebaseUid:  text("firebase_uid"),
    lastSignInAt: timestamp("last_sign_in_at", { withTimezone: true }),

    // Guest preferences (city, categories, price range, notification toggles)
    // — migrated from the legacy Firestore users/{uid} document.
    preferences:  jsonb("preferences"),
  },
  (t) => ({
    // Legacy raw-case unique index kept for deployed history. The normalized
    // unique index above is the enforced invariant for new writes.
    emailIdx:     uniqueIndex("users_email_idx").on(t.email).where(sql`${t.email} IS NOT NULL`),
    phoneIdx:     uniqueIndex("users_phone_idx").on(t.phone).where(sql`${t.phone} IS NOT NULL`),
    roleIdx:      index("users_role_idx").on(t.role),
    createdAtIdx: index("users_created_at_idx").on(t.createdAt),
    supabaseIdx:  index("users_supabase_uid_idx").on(t.supabaseUid),
    // Exactly one profile may claim a Supabase UID or a normalized email.
    // Partial and expression indexes because both columns are optional and
    // legacy values may carry surrounding whitespace or letter case.
    supabaseUniqueIdx: uniqueIndex("users_supabase_uid_unique_idx")
      .on(sql`btrim(${t.supabaseUid})`)
      .where(sql`${t.supabaseUid} IS NOT NULL AND btrim(${t.supabaseUid}) <> ''`),
    emailNormalizedIdx: uniqueIndex("users_email_normalized_unique_idx")
      .on(sql`lower(btrim(${t.email}))`)
      .where(sql`${t.email} IS NOT NULL AND btrim(${t.email}) <> ''`),
    firebaseIdx:  index("users_firebase_uid_idx").on(t.firebaseUid),
  })
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
