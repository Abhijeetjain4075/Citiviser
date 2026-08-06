// lib/supabase/mirror.ts — Mirror Supabase auth.users → public.users
//
// When a user signs in via Supabase (Google, Phone, Email, Magic Link),
// we want their profile data to live in our public.users table so we
// can FK to it from leads, bookings, notifications, etc.
//
// Strategy:
//   • On every authenticated request, lib/auth.requireAuth() checks
//     that the JWT is valid (Supabase HS256).
//   • It then calls ensureUserRow() which uses ON CONFLICT DO UPDATE
//     to upsert the user into public.users. If the row doesn't exist,
//     it's created from the JWT claims (uid, email, phone, name,
//     picture). If it does exist, we update last_seen_at.
//   • This is the same pattern Firebase Auth + Firestore used, just
//     with Postgres instead of Firestore.

import { eq } from "drizzle-orm";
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
    (!!adminEmail && !!emailLower && emailLower === adminEmail);

  // Try to insert. If conflict, update last_seen_at.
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
      isHost:        isAdmin || claims.isHost === true || (claims.role === "host"),
      emailVerified: claims.emailVerified ?? false,
    })
    .onConflictDoUpdate({
      target: users.id,
      set: {
        email:      claims.email ?? null,
        phone:      claims.phone ?? null,
        name:       claims.name ?? null,
        photo:      claims.picture ?? null,
        updatedAt:  new Date(),
        lastSeenAt: new Date(),
        isAdmin:    isAdmin || undefined,
        isHost:     isAdmin || claims.isHost === true || undefined,
        emailVerified: claims.emailVerified ?? undefined,
      },
    });
}
