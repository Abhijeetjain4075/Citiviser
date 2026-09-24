// lib/supabase/mirror.ts — Mirror Supabase auth.users → public.users
//
// When a user signs in via Supabase (Google, Phone, Email, Magic Link),
// we want their profile data to live in our public.users table so we
// can FK to it from leads, bookings, notifications, etc.
//
// WRITE-AMPLIFICATION POLICY (v2):
//   The previous implementation ran an upsert with ON CONFLICT DO UPDATE
//   on EVERY authenticated request — one extra DB write per auth check,
//   per request, per user. We now:
//     1. SELECT 1 first (cheap, no write).
//     2. INSERT only when the row is missing (first sign-in).
//     3. On existing rows, update last_seen_at at most once per hour
//        (conditional UPDATE ... WHERE last_seen_at < now() - interval).
//   Profile fields (email/name/photo) are written ONLY on insert — the
//   database row is never mutated from JWT claims afterwards, so no
//   request can rewrite trusted profile or authorization state (GLM §25).
//   Role/isAdmin/isHost are set exclusively on insert from the JWT/env —
//   ongoing authorization changes flow through app_metadata (admin.ts),
//   which lib/auth.ts reads live from the verified token.

import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { users } from "@/db/schema";

export interface MirrorClaims {
  uid:           string;
  email:         string | null;
  phone:         string | null;
  name?:         string;
  picture?:      string;
  emailVerified?: boolean;
  role?:         "customer" | "host" | "admin";
  isAdmin?:      boolean;
  isHost?:       boolean;
}

export async function ensureUserRow(claims: MirrorClaims): Promise<void> {
  const db = getDb();
  const adminEmail = process.env.ADMIN_EMAIL?.toLowerCase();
  const emailLower = claims.email?.toLowerCase();
  const isAdmin =
    claims.isAdmin === true ||
    (!!adminEmail && !!emailLower && claims.emailVerified === true && emailLower === adminEmail);

  // 1. Existence check — the common case is a single cheap SELECT.
  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(sql`${users.id} = ${claims.uid}`)
    .limit(1);

  if (existing.length === 0) {
    // 2. First sign-in: create the row. ON CONFLICT DO NOTHING keeps this
    //    race-safe if two requests insert concurrently.
    await db
      .insert(users)
      .values({
        id:            claims.uid,
        email:         claims.email ?? null,
        phone:         claims.phone ?? null,
        name:          claims.name ?? null,
        photo:         claims.picture ?? null,
        role:          claims.role ?? (isAdmin ? "admin" : "customer"),
        isAdmin,
        isHost:        isAdmin || claims.isHost === true || claims.role === "host",
        emailVerified: claims.emailVerified ?? false,
        lastSeenAt:    new Date(),
      })
      .onConflictDoNothing({ target: users.id });
    return;
  }

  // 3. Existing row: refresh last_seen_at at most once per hour.
  await db
    .update(users)
    .set({ lastSeenAt: new Date() })
    .where(
      sql`${users.id} = ${claims.uid}
          AND (${users.lastSeenAt} IS NULL OR ${users.lastSeenAt} < now() - interval '1 hour')`
    );
}
