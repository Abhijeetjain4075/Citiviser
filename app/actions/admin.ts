"use server";
// app/actions/admin.ts — Multi-admin management (Supabase app_metadata)
//
// AUTHORITATIVE ROLE MODEL (GLM §11/§26):
//   Admin/host status lives in Supabase Auth `app_metadata.role`. Only the
//   service-role key can write app_metadata — there is no client mechanism,
//   by design, so these server actions are the ONLY way admin status is
//   ever granted or revoked.
//   • lib/auth.ts reads app_metadata.role (or app_metadata.role === 'admin')
//     from the verified JWT on every request.
//   • The bootstrap ADMIN_EMAIL env var remains as emergency break-glass
//     access; it is documented in docs/DEPLOYMENT.md and can never be
//     altered from the client.
//   • The previous implementation set FIREBASE custom claims — a system
//     that nothing reads anymore after the Supabase migration. Dead
//     privilege surface; removed.
//
// IMPORTANT UX NOTE: app_metadata changes do NOT appear in the target
// user's current session — their JWT must refresh (sign out/in, or the
// automatic token refresh). Tell newly-promoted admins this explicitly.

import { z } from "zod";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { AuthError, type Caller } from "@/lib/auth";
import { authorizeAdmin, type AdminRisk } from "@/lib/adminAuthorization";
import { getSupabaseServer } from "@/lib/supabase/server";
import { createBlog } from "@/db/repo/blogs";
import { dbAtomic } from "@/db/client";
import { auditLog, bookings, leads, venues } from "@/db/schema";
import { eq, and, inArray, isNull } from "drizzle-orm";
import { generateId } from "@/lib/id";
import { auditTx, auditMandatory } from "@/lib/audit";
import { sanitizeUserHtml } from "@/lib/sanitizeServer";
import type { ActionResult, VenueCategory } from "@/types";

const VENUE_CATEGORIES: readonly string[] = [
  "Banquet Hall", "Farmhouse", "Resort", "Conference Room", "Marriage Garden",
  "Homestay", "Rooftop", "Lawn", "Hotel", "Other",
];
import { ActionError, toActionError } from "@/lib/actionErrors";

async function syncUserRoleRow(uid: string, patch: { isAdmin?: boolean; isHost?: boolean; role?: "customer" | "host" | "admin" }): Promise<void> {
  // public.users mirrors app_metadata for UI gating. A stale row here
  // resurrected demoted admins (verified audit 2026-09-25), so every
  // grant/revoke writes both stores and surfaces a failure to the caller.
  // The caller compensates the Auth change when this throws.
  const { getDb } = await import("@/db/client");
  const { users } = await import("@/db/schema");
  await getDb().update(users).set(patch).where(eq(users.id, uid));
}

const RoleChangeSchema = z.object({
  targetEmail: z.string().trim().email("Invalid email address").max(200),
  reason: z
    .string()
    .trim()
    .min(8, "A reason of at least 8 characters is required.")
    .max(500),
});

/** Map an authorization/audit failure to a safe caller-facing message. */
function roleActionError(error: unknown, fallback: string, context: string): string {
  if (error instanceof AuthError) {
    if (error.code === "MFA_REQUIRED") return error.message;
    if (error.code === "FORBIDDEN") return "Administrator access is required.";
    if (error.code === "UNAUTHENTICATED") return "Please sign in again.";
  }
  return toActionError(error, fallback, context);
}

/** Request metadata for the audit row (never logs secrets). */
async function adminRequestMeta(): Promise<{ ip: string | null; userAgent: string | null }> {
  const requestHeaders = await headers();
  const ip = (
    requestHeaders.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ??
    requestHeaders.get("x-real-ip") ??
    requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    null
  )?.slice(0, 45) ?? null;
  const userAgent = requestHeaders.get("user-agent")?.slice(0, 500) ?? null;
  return { ip, userAgent };
}

type RoleValue = "admin" | "host" | null;

function mirrorPatchFor(next: RoleValue, keepHost: boolean): {
  isAdmin: boolean;
  isHost: boolean;
  role: "customer" | "host" | "admin";
} {
  if (next === "admin") return { isAdmin: true, isHost: true, role: "admin" };
  if (next === "host") return { isAdmin: false, isHost: true, role: "host" };
  return { isAdmin: false, isHost: keepHost, role: keepHost ? "host" : "customer" };
}

/**
 * Change a user's role in Supabase Auth and the users mirror, with a
 * mandatory append-only audit trail and an explicit compensating strategy.
 *
 * Sequence:
 *   1. Re-read the live Auth record (defeats a stale lookup and a concurrent
 *      revoke/step change).
 *   2. Write a mandatory `*.requested` audit event. If audit storage fails,
 *      nothing is changed.
 *   3. Update app_metadata (the source of truth), then the users mirror.
 *   4. Write the outcome audit event. If any step fails, revert app_metadata
 *      and record a `*.failed` event, so no privilege change is left
 *      unaudited or half-applied.
 *
 * The target email is never written to the audit row; the target UID is the
 * durable identifier.
 */
async function changeUserRole(input: {
  actor: Caller;
  targetUid: string;
  nextRole: RoleValue;
  action: string;
  reason: string;
  risk: AdminRisk;
  mfaEnforced: boolean;
  assuranceLevel: Caller["assuranceLevel"];
  keepHost?: boolean;
  ip: string | null;
  userAgent: string | null;
}): Promise<"applied" | "unchanged"> {
  const supabase = getSupabaseServer();
  const { data, error } = await supabase.auth.admin.getUserById(input.targetUid);
  if (error || !data?.user) throw new Error("Target account could not be re-read.");

  const liveMetadata = (data.user.app_metadata as Record<string, unknown> | null) ?? {};
  const rawRole = liveMetadata.role;
  const previousRole: RoleValue =
    rawRole === "admin" || rawRole === "host" ? rawRole : null;
  if (previousRole === input.nextRole) return "unchanged";

  const preserved = { ...liveMetadata };
  delete preserved.role;

  const auditBase = {
    actor: { uid: input.actor.uid, email: input.actor.email ?? undefined },
    target: { type: "user" as const, id: input.targetUid },
    ip: input.ip,
    userAgent: input.userAgent,
  };

  // 1. Intent record first: an unaudited privilege change must never start.
  await auditMandatory({
    ...auditBase,
    action: `${input.action}.requested`,
    metadata: {
      reason: input.reason,
      previousRole,
      requestedRole: input.nextRole,
      outcome: "requested",
      risk: input.risk,
      assuranceLevel: input.assuranceLevel,
      mfaEnforced: input.mfaEnforced,
    },
  });

  try {
    await setAppMetadataRole(input.targetUid, input.nextRole, preserved);
    await syncUserRoleRow(input.targetUid, mirrorPatchFor(input.nextRole, input.keepHost === true));

    // 2. Outcome record. If this fails, the catch block reverts the grant.
    await auditMandatory({
      ...auditBase,
      action: input.action,
      metadata: {
        reason: input.reason,
        previousRole,
        resultingRole: input.nextRole,
        outcome: "applied",
        risk: input.risk,
        assuranceLevel: input.assuranceLevel,
        mfaEnforced: input.mfaEnforced,
      },
    });
    return "applied";
  } catch (mutationError) {
    let compensated = false;
    try {
      await setAppMetadataRole(input.targetUid, previousRole, preserved);
      await syncUserRoleRow(
        input.targetUid,
        mirrorPatchFor(previousRole, input.keepHost === true),
      );
      compensated = true;
    } catch (compensationError) {
      // Last resort: leave a visible, safe diagnostic. The next request's
      // ensureUserRow() repairs the mirror from app_metadata.
      console.error("[admin] role-change compensation failed.", {
        targetUid: input.targetUid,
        errorName: compensationError instanceof Error ? compensationError.name : "UnknownError",
      });
    }
    try {
      await auditMandatory({
        ...auditBase,
        action: `${input.action}.failed`,
        metadata: {
          reason: input.reason,
          previousRole,
          requestedRole: input.nextRole,
          outcome: "failed",
          compensated,
        },
      });
    } catch {
      console.error("[admin] failed to record the failed role change.", {
        targetUid: input.targetUid,
      });
    }
    throw mutationError;
  }
}

/** Look up a Supabase auth user by (lowercased) email via the service-role client. */
async function findUserByEmail(email: string): Promise<{ id: string; email: string | null; role?: string } | null> {
  const supabase = getSupabaseServer();
  // supabase-js has no direct email lookup — page through the user list.
  // Admin teams are small; 3 pages of 200 is plenty and bounded.
  for (let page = 1; page <= 3; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`Supabase admin lookup failed: ${error.message}`);
    const hit = data.users.find((u) => (u.email ?? "").toLowerCase() === email.toLowerCase());
    if (hit) {
      return {
        id: hit.id,
        email: hit.email ?? null,
        role: (hit.app_metadata as { role?: string } | null)?.role,
      };
    }
    if (data.users.length < 200) break;
  }
  return null;
}

async function setAppMetadataRole(userId: string, role: "admin" | "host" | null, preserve: Record<string, unknown>) {
  const supabase = getSupabaseServer();
  const appMetadata = { ...preserve } as Record<string, unknown>;
  if (role === null) delete appMetadata.role;
  else appMetadata.role = role;

  const { error } = await supabase.auth.admin.updateUserById(userId, { app_metadata: appMetadata });
  if (error) throw new Error(`Failed to update authorization metadata: ${error.message}`);
}

// ── Grant admin access to another user by email ──────────────────────────────
// High-risk: grants the highest privilege. Requires a reason, an AAL2 session
// when the actor has MFA enrolled (or ADMIN_REQUIRE_MFA=true), and a mandatory
// append-only audit trail with compensation on failure.
export async function setAdminClaim(formData: FormData): Promise<ActionResult> {
  let authorization;
  try {
    authorization = await authorizeAdmin({ risk: "high", minAssurance: "aal2" });
  } catch (err: unknown) {
    return { success: false, error: roleActionError(err, "Admin access required.", "admin.auth") };
  }

  const parsed = RoleChangeSchema.safeParse({
    targetEmail: formData.get("targetEmail")?.toString() || "",
    reason: formData.get("reason")?.toString() || "",
  });
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const { targetEmail, reason } = parsed.data;

  try {
    const targetUser = await findUserByEmail(targetEmail);
    if (!targetUser) {
      return { success: false, error: `No account found for ${targetEmail}. They must have signed in at least once before being promoted.` };
    }

    const meta = await adminRequestMeta();
    await changeUserRole({
      actor: authorization.caller,
      targetUid: targetUser.id,
      nextRole: "admin",
      action: "admin.role.grant",
      reason,
      risk: authorization.risk,
      mfaEnforced: authorization.mfaEnforced,
      assuranceLevel: authorization.assuranceLevel,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return { success: true };
  } catch (e: unknown) {
    console.error("[setAdminClaim] Failed:", e instanceof Error ? e.name : typeof e);
    return { success: false, error: roleActionError(e, "Failed to grant admin access. Please try again.", "admin.setAdminClaim") };
  }
}

// ── Grant host role (used by admin team/venue-ops tooling) ───────────────────
// High-risk: host access can reach guest inquiries and payout settings.
export async function setHostRole(formData: FormData): Promise<ActionResult> {
  let authorization;
  try {
    authorization = await authorizeAdmin({ risk: "high", minAssurance: "aal2" });
  } catch (err: unknown) {
    return { success: false, error: roleActionError(err, "Admin access required.", "admin.auth") };
  }

  const parsed = RoleChangeSchema.safeParse({
    targetEmail: formData.get("targetEmail")?.toString() || "",
    reason: formData.get("reason")?.toString() || "",
  });
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  try {
    const targetUser = await findUserByEmail(parsed.data.targetEmail);
    if (!targetUser) return { success: false, error: `No account found for ${parsed.data.targetEmail}.` };
    const meta = await adminRequestMeta();
    await changeUserRole({
      actor: authorization.caller,
      targetUid: targetUser.id,
      nextRole: "host",
      action: "admin.role.host_grant",
      reason: parsed.data.reason,
      risk: authorization.risk,
      mfaEnforced: authorization.mfaEnforced,
      assuranceLevel: authorization.assuranceLevel,
      keepHost: true,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return { success: true };
  } catch (e: unknown) {
    console.error("[setHostRole] Failed:", e instanceof Error ? e.name : typeof e);
    return { success: false, error: roleActionError(e, "Failed to grant host role.", "admin.setHostRole") };
  }
}

// ── Revoke admin access from another user by email ────────────────────────────
export async function removeAdminClaim(formData: FormData): Promise<ActionResult> {
  let authorization;
  try {
    authorization = await authorizeAdmin({ risk: "high", minAssurance: "aal2" });
  } catch (err: unknown) {
    return { success: false, error: roleActionError(err, "Admin access required.", "admin.auth") };
  }
  const caller = authorization.caller;

  const parsed = RoleChangeSchema.safeParse({
    targetEmail: formData.get("targetEmail")?.toString() || "",
    reason: formData.get("reason")?.toString() || "",
  });
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const { targetEmail, reason } = parsed.data;

  // Safeguard: prevent self-lockout.
  if ((caller.email ?? "").toLowerCase() === targetEmail.toLowerCase()) {
    return { success: false, error: "You cannot revoke your own admin access. Ask another admin to do this." };
  }

  try {
    // Break-glass: the bootstrap ADMIN_EMAIL account cannot be demoted via
    // the API — it would regain access on next sign-in anyway, so revoking
    // it silently would be misleading. Checked before the lookup so the
    // invariant holds regardless of Supabase state.
    const { getBootstrapAdminEmail } = await import("@/lib/authCookies");
    const bootstrapEmail = getBootstrapAdminEmail();
    if (bootstrapEmail && targetEmail.toLowerCase() === bootstrapEmail) {
      return { success: false, error: "The bootstrap admin account cannot be demoted (break-glass access)." };
    }

    const targetUser = await findUserByEmail(targetEmail);
    if (!targetUser) return { success: false, error: `No account found for ${targetEmail}.` };

    // Preserve an independent host grant when only admin is revoked.
    let keepHost = false;
    try {
      const { getDb } = await import("@/db/client");
      const { users } = await import("@/db/schema");
      const rows = await getDb().select({ isHost: users.isHost }).from(users).where(eq(users.id, targetUser.id)).limit(1);
      keepHost = rows[0]?.isHost === true;
    } catch {
      keepHost = false;
    }

    const meta = await adminRequestMeta();
    await changeUserRole({
      actor: caller,
      targetUid: targetUser.id,
      nextRole: null,
      action: "admin.role.revoke",
      reason,
      risk: authorization.risk,
      mfaEnforced: authorization.mfaEnforced,
      assuranceLevel: authorization.assuranceLevel,
      keepHost,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return { success: true };
  } catch (e: unknown) {
    console.error("[removeAdminClaim] Failed:", e instanceof Error ? e.name : typeof e);
    return { success: false, error: roleActionError(e, "Failed to revoke admin access. Please try again.", "admin.removeAdminClaim") };
  }
}

// ── Check a user's current admin status (for the management UI) ──────────────
// Read-only moderation: no MFA step-up and no mutation.
export async function checkAdminStatus(formData: FormData): Promise<ActionResult<{ isAdmin: boolean; uid: string }>> {
  try {
    await authorizeAdmin({ risk: "read" });
  } catch (err: unknown) {
    return { success: false, error: roleActionError(err, "Admin access required.", "admin.auth") };
  }

  const targetEmail = formData.get("targetEmail")?.toString() || "";
  if (!targetEmail) return { success: false, error: "Email is required." };

  try {
    const targetUser = await findUserByEmail(targetEmail);
    if (!targetUser) return { success: false, error: `No account found for ${targetEmail}.` };
    return {
      success: true,
      data: { isAdmin: targetUser.role === "admin", uid: targetUser.id },
    };
  } catch (e: unknown) {
    console.error("[checkAdminStatus] Failed:", e instanceof Error ? e.name : typeof e);
    return { success: false, error: "Lookup failed." };
  }
}

// ── Reset a venue ownership assignment (admin-only recovery) ────────────────
// Normal claim requests never assign ownership. An administrator approves a
// request only after reviewing an external evidence/case record. This recovery
// action is reserved for correcting an already-assigned, mistaken ownership
// mapping; it must not be used to bypass the claim-review queue.
// It only proceeds when no active booking would be orphaned.
function safelyRevalidateAdminPaths(paths: string[]): void {
  for (const path of paths) {
    try {
      revalidatePath(path);
    } catch (error) {
      // poka-yoke: do not report a committed ownership reset as failed
      // because the cache layer could not be invalidated.
      console.error("[admin] post-commit revalidation failed.", {
        path,
        errorName: error instanceof Error ? error.name : "UnknownError",
      });
    }
  }
}

const ResetClaimSchema = z.object({
  venueId: z.string().trim().min(1).max(120),
  reason: z.string().trim().min(12, "A reason is required for ownership recovery.").max(500),
});

export async function adminResetVenueClaim(formData: FormData): Promise<ActionResult> {
  let admin;
  try {
    admin = (await authorizeAdmin({ risk: "high" })).caller;
  } catch (err) {
    return { success: false, error: roleActionError(err, "Administrator access is required.", "admin.auth") };
  }

  const parsed = ResetClaimSchema.safeParse({
    venueId: formData.get("venueId")?.toString() || "",
    reason: formData.get("reason")?.toString() || "",
  });
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const requestHeaders = await headers();
  const ip = (
    requestHeaders.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ??
    requestHeaders.get("x-real-ip") ??
    requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    null
  )?.slice(0, 45) ?? null;
  const userAgent = requestHeaders.get("user-agent")?.slice(0, 500) ?? null;

  try {
    await dbAtomic(async (tx) => {
      const rows = await tx.select().from(venues).where(eq(venues.id, parsed.data.venueId)).limit(1).for("update");
      if (rows.length === 0) throw new ActionError("Venue not found.");
      const venue = rows[0];
      if (venue.deletedAt || venue.status === "deleted") {
        throw new ActionError("Cannot reset a deleted listing. Restore it through the separate restore workflow.");
      }
      if (venue.ownerUid === null) throw new ActionError("Venue is already unclaimed.");

      const activeBookings = await tx
        .select({ id: bookings.id })
        .from(bookings)
        .where(and(
          eq(bookings.venueId, venue.id),
          inArray(bookings.status, ["slot_locked", "utr_submitted", "confirmed"]),
          isNull(bookings.deletedAt),
        ))
        .limit(1)
        .for("update");
      if (activeBookings.length > 0) {
        throw new ActionError("Venue has active bookings — resolve them before resetting the claim.");
      }

      const activeLeads = await tx
        .select({ id: leads.id })
        .from(leads)
        .where(and(
          eq(leads.venueId, venue.id),
          inArray(leads.status, ["new", "pinged", "quoted", "pending_utr", "accepted", "paid"]),
          isNull(leads.deletedAt),
        ))
        .limit(1)
        .for("update");
      if (activeLeads.length > 0) {
        throw new ActionError("Venue has active guest inquiries — resolve or transfer them before resetting the claim.");
      }

      await tx.update(venues).set({
        ownerUid:   null,
        ownerEmail: null,
        ownerPhone: null,
        ownerName:  null,
        hostUpiId:  null,
        status:     "unclaimed",
        verified:   false,
        updatedAt:  new Date(),
      }).where(eq(venues.id, venue.id));

      await tx.insert(auditLog).values({
        id: generateId("audit"),
        actorUid: admin.uid,
        actorEmail: admin.email ?? null,
        action: "venue.claim.reset",
        targetType: "venue",
        targetId: venue.id,
        ip,
        userAgent,
        metadata: {
          reason: parsed.data.reason,
          previousOwnerUid: venue.ownerUid,
          previousStatus: venue.status,
          ownershipTransferred: false,
          resultingStatus: "unclaimed",
        },
      });
    });

    safelyRevalidateAdminPaths(["/admin", "/venues", "/host"]);
    return { success: true };
  } catch (e: unknown) {
    console.error("[adminResetVenueClaim] Failed:", e instanceof Error ? e.name : "UnknownError");
    return { success: false, error: toActionError(e, "Failed to reset venue claim.", "admin.resetVenueClaim") };
  }
}
// Replaces the legacy client-side Firestore addDoc in press-desk. The admin
// identity comes from the verified session; content is sanitized server-side;
// the post is stored in the canonical Postgres blogs table under
// "Platform Updates" (the canonical home for official news) and appears on
// /announcements, which reads published Platform Updates from Postgres.
const AnnouncementSchema = z.object({
  title:   z.string().trim().min(8, "Title too short").max(120),
  excerpt: z.string().trim().min(20, "Excerpt too short").max(200),
  content: z.string().trim().min(50, "Content too short").max(50000),
  coverImage: z.string().trim().url().optional().or(z.literal("")),
});

export async function publishAnnouncement(formData: FormData): Promise<ActionResult<{ slug: string }>> {
  let authorization;
  try {
    authorization = await authorizeAdmin({ risk: "high" });
  } catch (err: unknown) {
    return { success: false, error: roleActionError(err, "Admin access required.", "admin.auth") };
  }
  const caller = authorization.caller;

  const parsed = AnnouncementSchema.safeParse({
    title:      formData.get("title")?.toString() || "",
    excerpt:    formData.get("excerpt")?.toString() || "",
    content:    formData.get("content")?.toString() || "",
    coverImage: formData.get("coverImage")?.toString() || "",
  });
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
  const data = parsed.data;
  if (data.coverImage) {
    const { isAllowedImageUrl } = await import("@/lib/cover");
    if (!isAllowedImageUrl(data.coverImage)) {
      return { success: false, error: "Cover must be hosted on Cloudinary, Unsplash, Google, or Pollinations (https)." };
    }
  }

  const safeContent = sanitizeUserHtml(data.content);
  const base = data.title.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70);
  const slug = `${base || "announcement"}-${Math.random().toString(36).substring(2, 7)}`;
  const now = new Date();

  try {
    const id = await createBlog({
      title:      data.title,
      slug,
      excerpt:    data.excerpt,
      body:       safeContent,
      coverImage: data.coverImage || null,
      category:   "Platform Updates",
      status:     "published",
      authorUid:  caller.uid,
      authorName: "Citiviser Press",
      publishedAt: now,
      aiGenerated: false,
    });
    if (!id) throw new Error("Insert failed");

    // A published announcement is a privileged, public mutation. The audit
    // row is mandatory: if it cannot be written, remove the post again so no
    // unaudited publication survives.
    try {
      const meta = await adminRequestMeta();
      await auditMandatory({
        actor: { uid: caller.uid, email: caller.email ?? undefined },
        action: "blog.announcement.publish",
        target: { type: "blog", id },
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: {
          slug,
          risk: authorization.risk,
          assuranceLevel: authorization.assuranceLevel,
          mfaEnforced: authorization.mfaEnforced,
        },
      });
    } catch (auditError) {
      const { hardDeleteBlog: rollbackBlog } = await import("@/db/repo/blogs");
      try {
        await rollbackBlog(id);
      } catch {
        console.error("[publishAnnouncement] audit rollback delete failed.", {
          blogId: id,
          errorName: auditError instanceof Error ? auditError.name : "UnknownError",
        });
      }
      throw new Error("Announcement was not published because its audit record could not be written.");
    }

    revalidatePath("/announcements");
    revalidatePath("/blog");
    revalidatePath("/", "layout");
    return { success: true, data: { slug } };
  } catch (e: unknown) {
    console.error("[publishAnnouncement] Failed:", e instanceof Error ? e.name : "UnknownError");
    return { success: false, error: toActionError(e, "Failed to publish announcement.", "admin.publishAnnouncement") };
  }
}

// ── Admin add-venue (Postgres) ───────────────────────────────────────────────
// Replaces the legacy Firestore adminDb.collection("venues").add(). Admin
// creates a venue that is directly published (admin-seeded inventory), with
// the slug generated the same way the public flow does it.
const AdminVenueSchema = z.object({
  propertyName: z.string().trim().min(5, "Property name must be at least 5 characters").max(120),
  city:         z.string().trim().min(2, "City is required").max(80),
  category:     z.string().trim().min(1, "Category is required").max(40),
  price:        z.coerce.number().min(0),
  ownerEmail:   z.string().trim().email("Invalid email").or(z.literal("")).optional(),
  ownerPhone:   z.string().trim().max(15).optional(),
});

export async function adminCreateVenue(formData: FormData): Promise<ActionResult<{ venueId: string }>> {
  let admin;
  try {
    admin = (await authorizeAdmin({ risk: "high" })).caller;
  } catch (err: unknown) {
    return { success: false, error: roleActionError(err, "Admin access required.", "admin.auth") };
  }

  const parsed = AdminVenueSchema.safeParse({
    propertyName: formData.get("propertyName")?.toString() || "",
    city:         formData.get("city")?.toString() || "",
    category:     formData.get("category")?.toString() || "",
    price:        formData.get("price") || 0,
    ownerEmail:   formData.get("ownerEmail")?.toString() || "",
    ownerPhone:   formData.get("ownerPhone")?.toString() || "",
  });
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
  const data = parsed.data;

  try {
    let venueId = "";
    let attempts = 0;
    while (attempts < 2) {
      attempts += 1;
      try {
        venueId = await dbAtomic(async (tx) => {
      const id = generateId("venue");
      const slug = `${data.propertyName.toLowerCase()}-${data.city.toLowerCase()}`
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
      // Slug uniqueness: prefer clean slug, fall back to id-suffixed on collision.
      // Concurrent creators can still race check-then-insert; the unique index
      // is the final guard and the outer catch retries once (see below).
      const existing = await tx.select({ id: venues.id }).from(venues).where(eq(venues.slug, slug)).limit(1);
      const finalSlug = existing.length > 0 || attempts > 1 ? `${slug}-${id.slice(-6)}` : slug;

      // F-047: an administrator-created record is an unclaimed seed, not a
      // host-owned listing. It must never be published or verified until a
      // genuine claim is reviewed and approved (separate workflow).
      await tx.insert(venues).values({
        id,
        slug:         finalSlug,
        propertyName: data.propertyName,
        propertyType: VENUE_CATEGORIES.includes(data.category)
          ? (data.category as VenueCategory)
          : "Other",
        city:         data.city,
        country:      "India",
        price:        String(data.price),
        ownerUid:     null,
        ownerEmail:   data.ownerEmail || null,
        ownerPhone:   data.ownerPhone || null,
        status:       "unclaimed",
        verified:     false,
        listingType:  "Venue",
        images:       [],
        amenities:    [],
      });
      await auditTx(tx, {
        actor: { uid: admin.uid, email: admin.email ?? undefined },
        action: "venue.admin.create",
        target: { type: "venue", id },
        metadata: { ownerUid: null, status: "unclaimed", verified: false },
      });
      return id;
        });
        break;
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : "";
        if (attempts < 2 && /duplicate key|unique/i.test(msg)) continue;
        throw e;
      }
    }

    revalidatePath("/");
    revalidatePath("/venues");
    revalidatePath("/admin");
    return { success: true, data: { venueId } };
  } catch (e: unknown) {
    console.error("[adminCreateVenue] Failed:", e instanceof Error ? e.name : typeof e);
    return { success: false, error: toActionError(e, "Failed to create venue.", "admin.createVenue") };
  }
}
