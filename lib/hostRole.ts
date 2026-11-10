import "server-only";

import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { users } from "@/db/schema";
import { getSupabaseServer } from "@/lib/supabase/server";

/**
 * Confirm that a claimant's canonical Supabase Auth account still has the
 * same verified email as the application profile. Database mirror flags can
 * become stale after a user changes or un-verifies their Auth email.
 */
export async function assertVerifiedAuthIdentity(uid: string, expectedEmail: string): Promise<void> {
  const canonicalUid = typeof uid === "string" ? uid.trim() : "";
  const normalizedEmail = typeof expectedEmail === "string" ? expectedEmail.trim().toLowerCase() : "";
  if (!canonicalUid || canonicalUid.length > 128 || !normalizedEmail) {
    throw new Error("The claimant's verified account could not be confirmed.");
  }

  const { data, error } = await getSupabaseServer().auth.admin.getUserById(canonicalUid);
  const authUser = data?.user;
  const actualEmail = typeof authUser?.email === "string" ? authUser.email.trim().toLowerCase() : "";
  const emailConfirmedAt = authUser?.email_confirmed_at;

  if (error || !authUser || actualEmail !== normalizedEmail || !emailConfirmedAt) {
    throw new Error("The claimant's verified account changed. Re-verify the account before approval.");
  }
}


/**
 * Verify that the public profile still maps one-to-one to the canonical Auth
 * UID and retains an active host/admin role. Never use email equality or a
 * legacy Firebase UID to infer ownership.
 */
export async function assertCanonicalActiveHostProfile(uid: string): Promise<void> {
  const canonicalUid = typeof uid === "string" ? uid.trim() : "";
  if (!canonicalUid || canonicalUid.length > 128) {
    throw new Error("A canonical active host profile is required.");
  }

  const rows = await getDb()
    .select({
      id: users.id,
      supabaseUid: users.supabaseUid,
      role: users.role,
      isHost: users.isHost,
      deletedAt: users.deletedAt,
    })
    .from(users)
    .where(eq(users.id, canonicalUid))
    .limit(1);
  const profile = rows[0];

  if (
    !profile ||
    profile.deletedAt ||
    profile.id !== canonicalUid ||
    profile.supabaseUid !== canonicalUid ||
    !profile.isHost ||
    (profile.role !== "host" && profile.role !== "admin")
  ) {
    throw new Error("The listing owner must have one active canonical host profile.");
  }
}

/**
 * Verify the live Supabase Auth principal that owns a venue before public
 * publication. Profile email flags are deliberately not used: they may be
 * stale or detached from a legacy contact record.
 */
export async function assertVerifiedHostAuthIdentity(uid: string): Promise<{ email: string; role: "host" | "admin" }> {
  const canonicalUid = typeof uid === "string" ? uid.trim() : "";
  if (!canonicalUid || canonicalUid.length > 128) {
    throw new Error("The venue owner account could not be verified.");
  }

  const { data, error } = await getSupabaseServer().auth.admin.getUserById(canonicalUid);
  const user = data?.user;
  const email = typeof user?.email === "string" ? user.email.trim().toLowerCase() : "";
  const role = user?.app_metadata?.role;

  if (
    error ||
    !user ||
    user.id !== canonicalUid ||
    !email ||
    !user.email_confirmed_at ||
    (role !== "host" && role !== "admin")
  ) {
    throw new Error("The venue owner must have a current, verified Supabase host account.");
  }

  return { email, role };
}

/**
 * Promote a signed-in user to the host role using the authoritative Supabase
 * app_metadata claim, then synchronize the canonical public.users mirror.
 *
 * Never trust a client-supplied role. Preserve existing app_metadata fields
 * and never downgrade an administrator. A failed Auth or database update is
 * surfaced so callers can block the corresponding listing/claim write.
 */
export async function promoteHostRole(
  uid: string,
  callerIsAdmin = false,
  expectedVerifiedEmail?: string,
): Promise<void> {
  const canonicalUid = typeof uid === "string" ? uid.trim() : "";
  if (!canonicalUid || canonicalUid.length > 128) {
    throw new Error("Host access could not be synchronized. Please sign in again.");
  }

  const supabase = getSupabaseServer();
  const { data, error } = await supabase.auth.admin.getUserById(canonicalUid);
  if (error || !data.user) {
    throw new Error("Host access could not be synchronized. Please retry or contact support.");
  }

  if (expectedVerifiedEmail !== undefined) {
    const expected = expectedVerifiedEmail.trim().toLowerCase();
    const actual = typeof data.user.email === "string" ? data.user.email.trim().toLowerCase() : "";
    if (!expected || actual !== expected || !data.user.email_confirmed_at) {
      throw new Error("Host access could not be synchronized. The claimant's current verified email has changed.");
    }
  }

  const currentMetadata = (data.user.app_metadata ?? {}) as Record<string, unknown>;
  const isAdmin = callerIsAdmin || currentMetadata.role === "admin";
  const targetRole = isAdmin ? "admin" : "host";

  if (currentMetadata.role !== targetRole) {
    const { role: _oldRole, ...preservedMetadata } = currentMetadata;
    const { error: updateError } = await supabase.auth.admin.updateUserById(canonicalUid, {
      app_metadata: { ...preservedMetadata, role: targetRole },
    });
    if (updateError) {
      throw new Error("Host access could not be synchronized. Please retry or contact support.");
    }
  }

  const db = getDb();
  const updated = await db
    .update(users)
    .set({
      isHost: true,
      isAdmin,
      role: targetRole,
    })
    .where(eq(users.id, canonicalUid))
    .returning({ id: users.id });

  if (updated.length === 0) {
    throw new Error("Host access could not be synchronized. Please retry or contact support.");
  }
}
