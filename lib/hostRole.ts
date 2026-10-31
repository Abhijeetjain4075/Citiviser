import "server-only";

import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { users } from "@/db/schema";
import { getSupabaseServer } from "@/lib/supabase/server";

/**
 * Promote a signed-in user to the host role using the authoritative Supabase
 * app_metadata claim, then synchronize the canonical public.users mirror.
 *
 * Never trust a client-supplied role. Preserve existing app_metadata fields
 * and never downgrade an administrator. A failed Auth or database update is
 * surfaced so callers can block the corresponding listing/claim write.
 */
export async function promoteHostRole(uid: string, callerIsAdmin = false): Promise<void> {
  const canonicalUid = typeof uid === "string" ? uid.trim() : "";
  if (!canonicalUid || canonicalUid.length > 128) {
    throw new Error("Host access could not be synchronized. Please sign in again.");
  }

  const supabase = getSupabaseServer();
  const { data, error } = await supabase.auth.admin.getUserById(canonicalUid);
  if (error || !data.user) {
    throw new Error("Host access could not be synchronized. Please retry or contact support.");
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
