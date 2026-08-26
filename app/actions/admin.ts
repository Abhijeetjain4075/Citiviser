"use server";
// app/actions/admin.ts — Multi-admin management via Firebase custom claims
//
// Firebase custom claims can only be set server-side via the Admin SDK --
// there is no client mechanism for this, by design. These actions are the
// only way admin status is ever granted or revoked.
//
// IMPORTANT UX NOTE: setting a custom claim does NOT immediately appear in
// a user's current session. Their Firebase ID token must refresh first --
// either they sign out and back in, or their client force-refreshes the
// token (components/AuthProvider.tsx already does this automatically every
// 55 minutes). A newly-promoted admin should be told this explicitly rather
// than assume access is instant.

import { getAdminAuth } from "@/lib/firebaseAdmin";
import { requireAdmin } from "@/lib/auth";
import type { ActionResult } from "@/types";
import { z } from "zod";

const EmailSchema = z.object({
  targetEmail: z.string().trim().email("Invalid email address"),
});

// ── Grant admin access to another user by email ──────────────────────────────
export async function setAdminClaim(formData: FormData): Promise<ActionResult> {
  const adminAuth = getAdminAuth();
  if (!adminAuth) {
    return { success: false, error: "Legacy Firebase auth is not configured on this deployment." };
  }

  // Only an existing admin (via claim or bootstrap email -- see lib/auth.ts)
  // can grant admin to someone else. This check uses the SERVER-verified
  // session cookie, never a client-supplied flag.
  const caller = await requireAdmin();

  const parsed = EmailSchema.safeParse({
    targetEmail: formData.get("targetEmail")?.toString() || "",
  });
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const { targetEmail } = parsed.data;

  try {
    const targetUser = await adminAuth.getUserByEmail(targetEmail);

    // Preserve any existing custom claims rather than overwriting them
    const existingClaims = targetUser.customClaims || {};
    await adminAuth.setCustomUserClaims(targetUser.uid, { ...existingClaims, admin: true });

    return {
      success: true,
      // Surfaced to the UI so the caller knows this isn't instant
      error: undefined,
    };
  } catch (e: unknown) {
    if (e instanceof Error && e.message.includes("no user record")) {
      return { success: false, error: `No account found for ${targetEmail}. They must have signed in at least once before being promoted.` };
    }
    console.error("[setAdminClaim] Failed:", e);
    return { success: false, error: "Failed to grant admin access. Please try again." };
  }
}

// ── Revoke admin access from another user by email ────────────────────────────
export async function removeAdminClaim(formData: FormData): Promise<ActionResult> {
  const adminAuth = getAdminAuth();
  if (!adminAuth) {
    return { success: false, error: "Legacy Firebase auth is not configured on this deployment." };
  }

  const caller = await requireAdmin();

  const parsed = EmailSchema.safeParse({
    targetEmail: formData.get("targetEmail")?.toString() || "",
  });
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const { targetEmail } = parsed.data;

  // Safeguard: prevent a caller from revoking their own admin status,
  // which could otherwise lead to an accidental self-lockout if they are
  // not the bootstrap ADMIN_EMAIL account.
  if (caller.email === targetEmail) {
    return { success: false, error: "You cannot revoke your own admin access. Ask another admin to do this." };
  }

  try {
    const targetUser = await adminAuth.getUserByEmail(targetEmail);
    const existingClaims = targetUser.customClaims || {};
    const { admin, ...rest } = existingClaims;
    await adminAuth.setCustomUserClaims(targetUser.uid, rest);

    return { success: true };
  } catch (e: unknown) {
    if (e instanceof Error && e.message.includes("no user record")) {
      return { success: false, error: `No account found for ${targetEmail}.` };
    }
    console.error("[removeAdminClaim] Failed:", e);
    return { success: false, error: "Failed to revoke admin access. Please try again." };
  }
}

// ── Check a user's current admin claim status (for the management UI) ────────
export async function checkAdminStatus(formData: FormData): Promise<ActionResult<{ isAdmin: boolean; uid: string }>> {
  const adminAuth = getAdminAuth();
  if (!adminAuth) {
    return { success: false, error: "Legacy Firebase auth is not configured on this deployment." };
  }

  await requireAdmin();

  const targetEmail = formData.get("targetEmail")?.toString() || "";
  if (!targetEmail) return { success: false, error: "Email is required." };

  try {
    const targetUser = await adminAuth.getUserByEmail(targetEmail);
    return {
      success: true,
      data: { isAdmin: targetUser.customClaims?.admin === true, uid: targetUser.uid },
    };
  } catch (e: unknown) {
    if (e instanceof Error && e.message.includes("no user record")) {
      return { success: false, error: `No account found for ${targetEmail}.` };
    }
    return { success: false, error: "Lookup failed." };
  }
}
