// lib/supabase/mirror.ts — Mirror Supabase auth.users → public.users.
//
// Identity invariant:
//   public.users.id is the canonical Supabase Auth UID.
//   public.users.supabase_uid records the same exact UID for migration audits.
//   A matching email or phone is NEVER used to merge an Auth identity into a
//   legacy Firebase profile. Unique legacy contact fields are detached from the
//   new mirror row until an explicit, reviewed identity crosswalk is approved.
//
// Authorization invariant:
//   role/is_admin/is_host remain server-authored from verified claims/app_metadata
//   and are not rewritten from mutable user_metadata on routine requests.

import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { users } from "@/db/schema";

export interface MirrorClaims {
  uid: string;
  email: string | null;
  phone: string | null;
  name?: string;
  picture?: string;
  emailVerified?: boolean;
  role?: "customer" | "host" | "admin";
  isAdmin?: boolean;
  isHost?: boolean;
}

export class IdentityMappingConflictError extends Error {
  constructor() {
    super("Supabase UID is already mapped to legacy profile(s); reviewed identity reconciliation is required.");
    this.name = "IdentityMappingConflictError";
  }
}

function isUniqueConstraintViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { code?: unknown; cause?: { code?: unknown } };
  return candidate.code === "23505" || candidate.cause?.code === "23505";
}

async function findByCanonicalUid(db: ReturnType<typeof getDb>, uid: string) {
  const rows = await db
    .select({ id: users.id, supabaseUid: users.supabaseUid })
    .from(users)
    .where(eq(users.id, uid))
    .limit(1);
  return rows[0] ?? null;
}

async function findProfilesBySupabaseUid(db: ReturnType<typeof getDb>, uid: string) {
  return db
    .select({ id: users.id, supabaseUid: users.supabaseUid })
    .from(users)
    // Trim on both sides so legacy whitespace cannot bypass the collision gate.
    // Include soft-deleted rows: deletion is not proof that an identity mapping
    // is safe to reuse or overwrite.
    .where(sql`NULLIF(BTRIM(${users.supabaseUid}), '') = ${uid}`)
    .limit(2);
}

export async function ensureUserRow(claims: MirrorClaims): Promise<void> {
  const uid = claims.uid.trim();
  if (!uid || uid.length > 128) {
    throw new Error("A valid Supabase Auth UID is required to mirror a user.");
  }

  const db = getDb();
  const { isBootstrapAdmin } = await import("@/lib/authCookies");
  const isAdmin =
    claims.isAdmin === true ||
    isBootstrapAdmin(claims.email, claims.emailVerified === true);

  // 1. Exact UID lookup only. Never resolve an identity by matching email.
  const existing = await findByCanonicalUid(db, uid);

  // A Supabase UID already attached to a different legacy profile is an
  // unresolved identity crosswalk, not a profile that may be adopted. Check
  // this before either refreshing the canonical row or inserting a new one.
  const mappedProfiles = await findProfilesBySupabaseUid(db, uid);
  if (
    mappedProfiles.length > 1 ||
    mappedProfiles.some((profile) => profile.id !== uid)
  ) {
    throw new IdentityMappingConflictError();
  }

  if (existing) {
    if (existing.supabaseUid && existing.supabaseUid !== uid) {
      throw new Error("Canonical profile UID conflicts with its stored Supabase UID.");
    }

    // Store the exact Supabase UID linkage, and refresh last_seen at most hourly.
    await db
      .update(users)
      .set({
        supabaseUid: uid,
        lastSeenAt: new Date(),
      })
      .where(and(
        eq(users.id, uid),
        sql`(${users.lastSeenAt} IS NULL OR ${users.lastSeenAt} < now() - interval '1 hour') OR ${users.supabaseUid} IS NULL`,
      ));
    return;
  }

  // 2. Detect contact-field collisions without linking accounts. A legacy
  // Firebase profile may belong to the same person, but email/phone equality
  // is not a sufficient proof for an irreversible identity migration.
  const emailConflicts = claims.email
    ? await db
        .select({ id: users.id })
        .from(users)
        .where(and(
          sql`lower(trim(${users.email})) = lower(trim(${claims.email}))`,
          sql`${users.id} <> ${uid}`,
        ))
        .limit(1)
    : [];

  const phoneConflicts = claims.phone
    ? await db
        .select({ id: users.id })
        .from(users)
        .where(and(
          eq(users.phone, claims.phone),
          sql`${users.id} <> ${uid}`,
        ))
        .limit(1)
    : [];

  const hasContactConflict = emailConflicts.length > 0 || phoneConflicts.length > 0;
  const baseProfile = {
    id: uid,
    supabaseUid: uid,
    // Do not attach a legacy user's unique contact details to a new UID row.
    // The verified Auth email remains available to the request-scoped Caller.
    email: emailConflicts.length > 0 ? null : claims.email,
    phone: phoneConflicts.length > 0 ? null : claims.phone,
    name: claims.name ?? null,
    photo: claims.picture ?? null,
    role: claims.role ?? (isAdmin ? "admin" : "customer"),
    isAdmin,
    isHost: isAdmin || claims.isHost === true || claims.role === "host",
    emailVerified: claims.emailVerified ?? false,
    lastSeenAt: new Date(),
    lastSignInAt: new Date(),
  };

  // 3. Ignore a concurrent insert for this exact UID, but do not ignore
  //    unique collisions on legacy contact fields; those are handled below.
  try {
    await db
      .insert(users)
      .values(baseProfile)
      .onConflictDoNothing({ target: users.id });
  } catch (error) {
    // A contact value may become occupied after the preflight SELECT. Only
    // retry a uniqueness violation; transient/permission/schema failures must
    // still surface to the caller's error handling.
    if (!isUniqueConstraintViolation(error)) throw error;
  }

  let created = await findByCanonicalUid(db, uid);
  if (!created) {
    // A conflicting email/phone may have been inserted by another request
    // after the preflight checks. Retry once with contact fields detached.
    await db
      .insert(users)
      .values({
        ...baseProfile,
        email: null,
        phone: null,
      })
      .onConflictDoNothing({ target: users.id });
    created = await findByCanonicalUid(db, uid);
  }

  if (!created) {
    throw new Error("Could not create the canonical public.users profile for this Supabase Auth UID.");
  }
  if (created.supabaseUid && created.supabaseUid !== uid) {
    throw new Error("New profile UID mapping does not match the authenticated Supabase UID.");
  }

  if (hasContactConflict) {
    // Avoid logging email, phone, or profile contents. The separate audit /
    // reconciliation workflow must resolve any legacy identity relationship.
    console.warn("[auth-mirror] Contact-field conflict; canonical UID profile created without conflicting contact fields.", {
      uid,
      emailConflict: emailConflicts.length > 0,
      phoneConflict: phoneConflicts.length > 0,
    });
  }
}
