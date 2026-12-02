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
    // Copy without `role`: spreading then deleting avoids an unused binding.
    const preservedMetadata: Record<string, unknown> = { ...currentMetadata };
    delete preservedMetadata.role;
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
