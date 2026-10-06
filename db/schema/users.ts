// db/schema/users.ts — Users table
//
// Maps directly to Firebase Auth users. The `id` column IS the Firebase
// Auth UID. We keep Firebase Auth for identity (Google + Phone + Email
// sign-in) but store all the user profile data in Postgres so we can
// query it with SQL and join it to the rest of the domain.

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

    // Supabase Auth (set by lib/supabase/mirror.ts on first sign-in,
    // or backfilled by scripts/invite-users-to-supabase.ts)
    supabaseUid:  text("supabase_uid"),
    firebaseUid:  text("firebase_uid"),
    lastSignInAt: timestamp("last_sign_in_at", { withTimezone: true }),

    // Guest preferences (city, categories, price range, notification toggles)
    // — migrated from the legacy Firestore users/{uid} document.
    preferences:  jsonb("preferences"),
  },
  (t) => ({
    emailIdx:     uniqueIndex("users_email_idx").on(t.email).where(sql`${t.email} IS NOT NULL`),
    phoneIdx:     uniqueIndex("users_phone_idx").on(t.phone).where(sql`${t.phone} IS NOT NULL`),
    roleIdx:      index("users_role_idx").on(t.role),
    createdAtIdx: index("users_created_at_idx").on(t.createdAt),
    supabaseIdx:  index("users_supabase_uid_idx").on(t.supabaseUid),
    firebaseIdx:  index("users_firebase_uid_idx").on(t.firebaseUid),
  })
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
