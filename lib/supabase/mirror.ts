// lib/supabase/mirror.ts — Mirror Supabase auth.users → public.users.
//
// Identity invariant:
//   public.users.id is the canonical Supabase Auth UID.
//   public.users.supabase_uid records the same exact UID for migration audits.
//   A matching email or phone is NEVER used to merge an Auth identity into a
//   legacy Firebase profile. Unique legacy contact fields are detached from the
//   new mirror row until an explicit, reviewed identity crosswalk is approved.
//
// Failure invariant:
//   A missing, stale, duplicated or ambiguous mapping never resolves to an
//   authenticated caller. It raises a typed error that lib/auth.ts turns into a
//   fail-closed response and a manual reconciliation path.
//     • IdentityMappingConflictError — the verified UID is attached to another
//       profile, is attached to several profiles, or the canonical row's stored
//       UID disagrees with the primary key.
//     • AccountDeletedError — the canonical profile is soft-deleted. Signing in
//       again must not resurrect deleted privileges.
//
// Authorization invariant:
//   role/is_admin/is_host remain server-authored from verified claims/app_metadata
//   and are not rewritten from mutable user_metadata on routine requests.

import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { users } from "@/db/schema";
import { resolveRoles } from "@/lib/authPolicy";
import { correlationId } from "@/lib/logPrivacy";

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

export type IdentityConflictReason = "ambiguous_uid" | "canonical_mismatch";

export class IdentityMappingConflictError extends Error {
  readonly reason: IdentityConflictReason;

  constructor(reason: IdentityConflictReason = "ambiguous_uid") {
    super(
      reason === "canonical_mismatch"
        ? "The canonical profile stores a different Supabase UID; reviewed identity reconciliation is required."
        : "Supabase UID is already mapped to legacy profile(s); reviewed identity reconciliation is required.",
    );
    this.name = "IdentityMappingConflictError";
    this.reason = reason;
  }
}

export class AccountDeletedError extends Error {
  constructor() {
    super("This account is deleted. Signing in again does not restore its access.");
    this.name = "AccountDeletedError";
  }
}

function isUniqueConstraintViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { code?: unknown; cause?: { code?: unknown } };
  return candidate.code === "23505" || candidate.cause?.code === "23505";
}

function normalizeContact(value: string | null | undefined): string {
  return (value ?? "").trim();
}

async function findByCanonicalUid(db: ReturnType<typeof getDb>, uid: string) {
  const rows = await db
    .select({
      id: users.id,
      supabaseUid: users.supabaseUid,
      email: users.email,
      deletedAt: users.deletedAt,
    })
    .from(users)
    .where(eq(users.id, uid))
    .limit(1);
  return rows[0] ?? null;
}

/**
 * Every profile that already records this Supabase UID in `supabase_uid`.
 * Trimmed on both sides so whitespace cannot bypass the gate. Soft-deleted
 * profiles are included: deletion is not proof that a UID is safe to reuse.
 */
async function findProfilesBySupabaseUid(db: ReturnType<typeof getDb>, uid: string) {
  return db
    .select({ id: users.id, supabaseUid: users.supabaseUid })
    .from(users)
    .where(sql`NULLIF(BTRIM(${users.supabaseUid}), '') = ${uid}`)
    .limit(2);
}

/** Any other profile that holds this normalized email, including deleted rows. */
async function findEmailOwner(
  db: ReturnType<typeof getDb>,
  email: string,
  uid: string,
) {
  const normalized = normalizeContact(email);
  if (!normalized) return null;
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(and(
      sql`lower(trim(${users.email})) = lower(${normalized})`,
      sql`${users.id} <> ${uid}`,
    ))
    .limit(1);
  return rows[0] ?? null;
}

/**
 * Refresh an existing canonical profile.
 *
 * The verified Auth record is the only authority for `email` and
 * `email_verified`. Stale mirror values from an earlier session are corrected
 * here: a revoked/unverified email drops the trusted flag, and a changed,
 * verified email is adopted only when no other profile owns it. A collision is
 * not a merge — the profile keeps its old email, loses the verified flag, and
 * the operator reconciliation procedure resolves the ownership question.
 */
async function refreshCanonicalProfile(
  db: ReturnType<typeof getDb>,
  existing: {
    id: string;
    supabaseUid: string | null;
    email: string | null;
    deletedAt: Date | null;
  },
  claims: MirrorClaims,
  uid: string,
): Promise<void> {
  if (existing.deletedAt) throw new AccountDeletedError();
  if (existing.supabaseUid && existing.supabaseUid.trim() !== uid) {
    throw new IdentityMappingConflictError("canonical_mismatch");
  }

  const verified = claims.emailVerified === true;
  const nextEmail = normalizeContact(claims.email);
  let emailToWrite: string | null = null;
  let emailVerified = verified;

  if (verified && nextEmail && nextEmail.toLowerCase() !== normalizeContact(existing.email).toLowerCase()) {
    const owner = await findEmailOwner(db, nextEmail, uid);
    if (owner) {
      // Do not merge, do not overwrite the other profile. Fail the verified
      // flag closed instead of keeping stale trust.
      emailVerified = false;
      console.warn("[auth-mirror] Verified email is owned by another profile; keeping it detached.", {
        correlationId: correlationId(uid),
        emailMismatch: true,
      });
    } else {
      emailToWrite = nextEmail;
    }
  }

  const baseUpdate = {
    supabaseUid: uid,
    emailVerified,
    lastSeenAt: new Date(),
  };

  try {
    await db
      .update(users)
      .set(emailToWrite ? { ...baseUpdate, email: emailToWrite } : baseUpdate)
      .where(eq(users.id, uid));
  } catch (error) {
    // A concurrent insert can take the normalized email between the preflight
    // SELECT and this UPDATE. Retry once without the email, fail-closed.
    if (!isUniqueConstraintViolation(error)) throw error;
    await db
      .update(users)
      .set({ ...baseUpdate, emailVerified: false })
      .where(eq(users.id, uid));
    console.warn("[auth-mirror] Email ownership race; verified flag dropped.", {
      correlationId: correlationId(uid),
    });
  }
}

export async function ensureUserRow(claims: MirrorClaims): Promise<void> {
  const uid = normalizeContact(claims.uid);
  if (!uid || uid.length > 128) {
    throw new Error("A valid Supabase Auth UID is required to mirror a user.");
  }

  const db = getDb();
  // Authorization comes from the single policy. An email that matches the
  // bootstrap address must also be verified on the Auth record, or a fresh
  // unverified sign-up would be mirrored with is_admin/is_host = true.
  const roles = resolveRoles({
    appMetadataRole: claims.isAdmin === true ? "admin" : claims.role ?? null,
    email: claims.email,
    emailVerified: claims.emailVerified === true,
  });
  const isAdmin = roles.isAdmin;

  // 1. A UID attached to a different profile, or to several profiles, is an
  //    unresolved identity crosswalk. Check before any read of the canonical
  //    row or any write, so a legacy claim can never be adopted silently.
  const mappedProfiles = await findProfilesBySupabaseUid(db, uid);
  if (
    mappedProfiles.length > 1 ||
    mappedProfiles.some((profile) => profile.id !== uid)
  ) {
    throw new IdentityMappingConflictError("ambiguous_uid");
  }

  // 2. Exact UID lookup only. Never resolve an identity by matching email.
  const existing = await findByCanonicalUid(db, uid);
  if (existing) {
    await refreshCanonicalProfile(db, existing, claims, uid);
    return;
  }

  // 3. Detect contact-field collisions without linking accounts. A legacy
  //    Firebase profile may belong to the same person, but email/phone
  //    equality is not sufficient proof for an irreversible identity merge.
  const emailConflicts = await findEmailOwner(db, normalizeContact(claims.email), uid);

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

  const emailConflict = Boolean(emailConflicts);
  const phoneConflict = phoneConflicts.length > 0;
  const hasContactConflict = emailConflict || phoneConflict;
  const baseProfile = {
    id: uid,
    supabaseUid: uid,
    // Do not attach a legacy user's unique contact details to a new UID row.
    // The verified Auth email remains available to the request-scoped Caller.
    // Each contact field is detached independently: a phone collision must not
    // discard a free email.
    email: emailConflict ? null : normalizeContact(claims.email) || null,
    phone: phoneConflict ? null : claims.phone,
    name: claims.name ?? null,
    photo: claims.picture ?? null,
    role: roles.role,
    isAdmin,
    isHost: roles.isHost || claims.isHost === true,
    emailVerified: emailConflict ? false : claims.emailVerified === true,
    lastSeenAt: new Date(),
    lastSignInAt: new Date(),
  };

  // 4. Ignore a concurrent insert for this exact UID, but do not ignore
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
        emailVerified: false,
      })
      .onConflictDoNothing({ target: users.id });
    created = await findByCanonicalUid(db, uid);
  }

  if (!created) {
    throw new Error("Could not create the canonical public.users profile for this Supabase Auth UID.");
  }
  if (created.supabaseUid && created.supabaseUid.trim() !== uid) {
    throw new IdentityMappingConflictError("canonical_mismatch");
  }
  if (created.deletedAt) throw new AccountDeletedError();
  if (!created.supabaseUid) {
    // Another writer inserted the row between the two lookups without the UID
    // linkage. Repair it exactly once; never touch any other column.
    await db
      .update(users)
      .set({ supabaseUid: uid })
      .where(and(eq(users.id, uid), sql`${users.supabaseUid} IS NULL`));
  }

  if (hasContactConflict) {
    // Avoid logging email, phone, or profile contents. The separate audit /
    // reconciliation workflow must resolve any legacy identity relationship.
    console.warn("[auth-mirror] Contact-field conflict; canonical UID profile created without conflicting contact fields.", {
      correlationId: correlationId(uid),
      emailConflict,
      phoneConflict,
    });
  }
}
