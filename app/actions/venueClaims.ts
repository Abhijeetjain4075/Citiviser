"use server";

import { headers } from "next/headers";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { dbAtomic, getDb } from "@/db/client";
import { auditLog, bookings, leads, moderationLogs, users, venueVerifications, venues } from "@/db/schema";
import { dispatchNotification } from "@/db/repo/notifications";
import { getUserById } from "@/db/repo/users";
import { requireAuth } from "@/lib/auth";
import { authorizeAdmin } from "@/lib/adminAuthorization";
import { checkRateLimit } from "@/lib/rateLimit";
import { assertVerifiedAuthIdentity, promoteHostRole } from "@/lib/hostRole";
import { generateId } from "@/lib/id";
import { isVenueClaimable } from "@/lib/venueClaim";
import { revalidateVenueSurfaces } from "@/lib/revalidateVenue";
import { findActiveAdministrator } from "@/db/repo/venueVerification";
import {
  factsResetOnOwnershipTransfer,
  isEvidenceTypeAllowed,
  isValidCaseReference,
  recheckDateFor,
  requiresDualReview,
  resolveSecondReviewer,
} from "@/lib/verification";
import type { ActionResult } from "@/types";
import { z } from "zod";

const ACTIVE_BOOKING_STATUSES = ["slot_locked", "utr_submitted", "confirmed"] as const;
const ACTIVE_LEAD_STATUSES = ["new", "pinged", "quoted", "pending_utr", "accepted", "paid"] as const;

const ClaimRequestSchema = z.object({
  venueId: z.string().trim().min(1).max(120),
  authorityRelationship: z.literal("owner"),
  declarationAccepted: z.literal(true),
});

const ClaimReviewSchema = z.object({
  requestId: z.string().trim().min(8).max(120),
  decision: z.enum(["approved", "rejected"]),
  reason: z.string().trim().min(12).max(1200),
  evidenceReference: z.string().trim()
    .refine(isValidCaseReference, "Use a 6–160 character evidence/case reference, not a link.")
    .optional()
    .or(z.literal("")),
  evidenceType: z.string().trim().max(64).optional().or(z.literal("")),
  evidenceReviewed: z.boolean(),
  conflictDeclared: z.boolean(),
  secondReviewerUid: z.string().trim().max(128).optional().or(z.literal("")),
});

class VenueClaimWorkflowError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VenueClaimWorkflowError";
  }
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof VenueClaimWorkflowError ? error.message : fallback;
}

function safelyRevalidateClaimPaths(paths: string[]): void {
  for (const path of paths) {
    try {
      revalidatePath(path);
    } catch (error) {
      // poka-yoke: a cache invalidation failure after commit must not make
      // callers retry an already-persisted claim/ownership transaction.
      console.error("[venueClaims] post-commit revalidation failed.", {
        path,
        errorName: error instanceof Error ? error.name : "UnknownError",
      });
    }
  }
}

/**
 * Submit a claim request without assigning ownership or enabling host access.
 * Only an administrator may transfer ownership after recording an evidence
 * reference and decision. Claimant identity always comes from requireAuth().
 */
export async function submitVenueClaimRequest(
  formData: FormData,
): Promise<ActionResult<{ venueId: string; requestId: string }>> {
  let caller;
  try {
    caller = await requireAuth();
  } catch {
    return { success: false, error: "Please sign in again to request a listing claim." };
  }

  if (!caller.email || !caller.emailVerified) {
    return { success: false, error: "Verify your email address before requesting a listing claim." };
  }

  try {
    // The Supabase JWT supplies the current verified email, but re-check the
    // Auth record so a stale token/profile flag cannot authorize a claim.
    // The public.users email may be intentionally null when a legacy profile
    // owns the same unique contact value; never merge or copy that identity.
    await assertVerifiedAuthIdentity(caller.uid, caller.email);
  } catch {
    return { success: false, error: "Your current Supabase Auth email could not be verified. Please verify again and retry." };
  }

  let profile;
  try {
    profile = await getUserById(caller.uid);
  } catch {
    return { success: false, error: "Your account profile could not be verified. Please retry." };
  }
  if (
    !profile ||
    profile.deletedAt ||
    profile.id !== caller.uid ||
    profile.supabaseUid !== caller.uid
  ) {
    return { success: false, error: "Your canonical account profile needs secure reconciliation before a claim request can be submitted." };
  }

  const parsed = ClaimRequestSchema.safeParse({
    venueId: formData.get("venueId")?.toString() ?? "",
    authorityRelationship: formData.get("authorityRelationship")?.toString() ?? "",
    declarationAccepted: formData.get("declarationAccepted") === "on",
  });
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid claim request." };
  }
  const data = parsed.data;

  const requestHeaders = await headers();
  const requestIp = (
    requestHeaders.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ??
    requestHeaders.get("x-real-ip") ??
    requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    null
  )?.slice(0, 45) ?? null;
  const requestUserAgent = requestHeaders.get("user-agent")?.slice(0, 500) ?? null;
  const rateLimitKeyIp = requestIp ?? "unknown";

  const [userLimit, ipLimit] = await Promise.all([
    checkRateLimit({
      key: `venue:claim-request:user:${caller.uid}`,
      max: 3,
      windowMs: 60 * 60 * 1000,
      failClosed: true,
    }),
    checkRateLimit({
      key: `venue:claim-request:ip:${rateLimitKeyIp}`,
      max: 12,
      windowMs: 60 * 60 * 1000,
      failClosed: true,
    }),
  ]);
  const deniedLimit = !userLimit.allowed ? userLimit : !ipLimit.allowed ? ipLimit : null;
  if (deniedLimit) {
    return {
      success: false,
      error: deniedLimit.backendUnavailable
        ? "Claim requests are temporarily unavailable. Please retry shortly."
        : "You have reached the claim-request limit. Please try again later.",
    };
  }

  const requestId = generateId("claim");

  try {
    await dbAtomic(async (tx) => {
      // The venue row serializes concurrent claim requests for the same listing.
      const venueRows = await tx
        .select({
          id: venues.id,
          status: venues.status,
          ownerUid: venues.ownerUid,
          deletedAt: venues.deletedAt,
        })
        .from(venues)
        .where(eq(venues.id, data.venueId))
        .limit(1)
        .for("update");
      const venue = venueRows[0];
      if (!venue || !isVenueClaimable(venue)) {
        throw new VenueClaimWorkflowError("This listing is no longer available for a claim request.");
      }

      // Re-check the claimant's canonical account inside the same transaction.
      // Lock order is venue -> user, matching administrator approval.
      const claimantRows = await tx
        .select({
          id: users.id,
          supabaseUid: users.supabaseUid,
          deletedAt: users.deletedAt,
        })
        .from(users)
        .where(eq(users.id, caller.uid))
        .limit(1)
        .for("update");
      const lockedClaimant = claimantRows[0];
      if (
        !lockedClaimant ||
        lockedClaimant.deletedAt ||
        lockedClaimant.id !== caller.uid ||
        lockedClaimant.supabaseUid !== caller.uid
      ) {
        throw new VenueClaimWorkflowError("Your canonical account changed during the claim request. Please sign in again and retry.");
      }

      const activeBookings = await tx
        .select({ id: bookings.id })
        .from(bookings)
        .where(and(
          eq(bookings.venueId, data.venueId),
          inArray(bookings.status, [...ACTIVE_BOOKING_STATUSES]),
          isNull(bookings.deletedAt),
        ))
        .limit(1)
        .for("update");
      if (activeBookings.length > 0) {
        throw new VenueClaimWorkflowError("This listing has an active reservation and requires manual support review.");
      }

      const activeLeads = await tx
        .select({ id: leads.id })
        .from(leads)
        .where(and(
          eq(leads.venueId, data.venueId),
          inArray(leads.status, [...ACTIVE_LEAD_STATUSES]),
          isNull(leads.deletedAt),
        ))
        .limit(1)
        .for("update");
      if (activeLeads.length > 0) {
        throw new VenueClaimWorkflowError("This listing has an existing guest inquiry or quote and requires manual support review.");
      }

      // Claim requests and their decisions are append-only moderation events.
      // A pending request has no matching venue_claim_review event.
      const priorRequests = await tx
        .select({ id: moderationLogs.id })
        .from(moderationLogs)
        .where(and(
          eq(moderationLogs.type, "venue_claim_request"),
          eq(moderationLogs.docId, data.venueId),
        ))
        .orderBy(desc(moderationLogs.createdAt))
        .for("update");

      if (priorRequests.length > 0) {
        const priorReviews = await tx
          .select({ docId: moderationLogs.docId })
          .from(moderationLogs)
          .where(and(
            eq(moderationLogs.type, "venue_claim_review"),
            inArray(moderationLogs.docId, priorRequests.map((request) => request.id)),
          ))
          .for("update");
        const reviewedIds = new Set(priorReviews.map((review) => review.docId));
        if (priorRequests.some((request) => !reviewedIds.has(request.id))) {
          throw new VenueClaimWorkflowError("A claim request for this listing is already under review.");
        }
      }

      await tx.insert(moderationLogs).values({
        id: requestId,
        type: "venue_claim_request",
        docId: data.venueId,
        authorUid: caller.uid,
        decision: "submitted",
        reason: "Claimant confirmed they can provide independent evidence of authority; no ownership or access is granted by this request.",
        scores: {
          authorityRelationship: data.authorityRelationship,
          declarationAccepted: true,
          schemaVersion: 1,
        },
      });

      // The claim event and its audit record commit atomically. A claim must
      // never be accepted without its immutable privileged-action trace.
      await tx.insert(auditLog).values({
        id: generateId("audit"),
        actorUid: caller.uid,
        actorEmail: caller.email,
        action: "venue.claim.requested",
        targetType: "venue",
        targetId: data.venueId,
        ip: requestIp,
        userAgent: requestUserAgent,
        metadata: {
          requestId,
          authorityRelationship: data.authorityRelationship,
          ownershipTransferred: false,
          status: "submitted",
        },
      });
    });

    safelyRevalidateClaimPaths(["/admin/venue-claims", "/host"]);
    return { success: true, data: { venueId: data.venueId, requestId } };
  } catch (error) {
    return { success: false, error: errorMessage(error, "The claim request could not be submitted.") };
  }
}

/**
 * Admin decision for a claim request. Approval requires an evidence/case
 * reference and still places the venue in pending publication review.
 */
export async function reviewVenueClaimRequest(
  formData: FormData,
): Promise<ActionResult<{ venueId: string }>> {
  let admin;
  try {
    // High-risk: approval transfers listing ownership. The MFA policy and the
    // live role re-check come from the single admin contract.
    admin = (await authorizeAdmin({ risk: "high" })).caller;
  } catch (err) {
    const message = err instanceof Error && /multi-factor/i.test(err.message)
      ? err.message
      : "Administrator access is required.";
    return { success: false, error: message };
  }

  const parsed = ClaimReviewSchema.safeParse({
    requestId: formData.get("requestId")?.toString() ?? "",
    decision: formData.get("decision")?.toString() ?? "",
    reason: formData.get("reason")?.toString() ?? "",
    evidenceReference: formData.get("evidenceReference")?.toString() ?? "",
    evidenceType: formData.get("evidenceType")?.toString() ?? "",
    evidenceReviewed: formData.get("evidenceReviewed") === "on",
    conflictDeclared: formData.get("conflictDeclared") === "on",
    secondReviewerUid: formData.get("secondReviewerUid")?.toString() ?? "",
  });
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid claim decision." };
  }
  const data = parsed.data;
  if (data.decision === "approved" && (!data.evidenceReference || !data.evidenceReviewed)) {
    return { success: false, error: "Independent authority evidence must be reviewed and its internal case reference recorded before approval." };
  }
  if (data.decision === "approved" && !isEvidenceTypeAllowed("ownership_authority", data.evidenceType)) {
    return { success: false, error: "Choose the ownership evidence type you reviewed. A declaration, email or AI score is not evidence." };
  }
  if (data.decision === "approved" && !data.conflictDeclared) {
    return { success: false, error: "Confirm that you have no ownership, employment or family conflict on this listing." };
  }

  // Load only the claimant identity required for the approval decision.
  type ClaimRequestProjection = {
    id: string;
    venueId: string;
    claimantUid: string;
    decision: string;
    type: string;
  };
  let claimRequest: ClaimRequestProjection | undefined;
  let claimant: Awaited<ReturnType<typeof getUserById>> | null = null;
  let claimantEmail: string | null = null;
  try {
    const db = getDb();
    const requestRows = await db
      .select({
        id: moderationLogs.id,
        venueId: moderationLogs.docId,
        claimantUid: moderationLogs.authorUid,
        decision: moderationLogs.decision,
        scores: moderationLogs.scores,
        type: moderationLogs.type,
      })
      .from(moderationLogs)
      .where(eq(moderationLogs.id, data.requestId))
      .limit(1);
    const requestRow = requestRows[0];
    if (!requestRow || requestRow.type !== "venue_claim_request" || requestRow.decision !== "submitted" || !requestRow.claimantUid) {
      return { success: false, error: "The claim request was not found or is not reviewable." };
    }
    const requestScores = (requestRow.scores ?? {}) as Record<string, unknown>;
    if (data.decision === "approved" && requestScores.authorityRelationship !== "owner") {
      return { success: false, error: "Only a legal property owner can receive owner-level listing access through this claim workflow. Please contact support for a separately reviewed delegation process." };
    }
    claimRequest = {
      ...requestRow,
      claimantUid: requestRow.claimantUid,
    };

    if (data.decision === "approved" && claimRequest.claimantUid === admin.uid) {
      return { success: false, error: "An administrator cannot approve their own listing claim." };
    }

    if (data.decision === "approved") {
      claimant = await getUserById(claimRequest.claimantUid);
      if (
        !claimant ||
        claimant.deletedAt ||
        claimant.id !== claimRequest.claimantUid ||
        claimant.supabaseUid !== claimRequest.claimantUid
      ) {
        return { success: false, error: "The claimant's canonical account profile is no longer eligible for ownership transfer." };
      }

      // The request audit event is the immutable snapshot of the Auth email
      // used at submission. The live Auth check below verifies it still belongs
      // to this exact UID and remains confirmed before granting ownership.
      const requestAuditRows = await db
        .select({ actorEmail: auditLog.actorEmail })
        .from(auditLog)
        .where(and(
          eq(auditLog.action, "venue.claim.requested"),
          eq(auditLog.targetType, "venue"),
          eq(auditLog.targetId, claimRequest.venueId),
          eq(auditLog.actorUid, claimRequest.claimantUid),
          sql`${auditLog.metadata}->>'requestId' = ${data.requestId}`,
        ));
      if (requestAuditRows.length !== 1) {
        return { success: false, error: "The original claim audit record is missing or ambiguous. This claim requires manual identity reconciliation." };
      }
      claimantEmail = requestAuditRows[0]?.actorEmail?.trim().toLowerCase() ?? null;
      if (!claimantEmail) {
        return { success: false, error: "The original verified request email is unavailable. This claim requires manual identity reconciliation." };
      }
    }
  } catch {
    return { success: false, error: "The claim review service is temporarily unavailable. Please retry." };
  }

  if (data.decision === "approved") {
    try {
      // Re-read the current Supabase Auth user immediately before approval.
      // The database profile's emailVerified flag alone can be stale after an
      // Auth email change or verification reset.
      await assertVerifiedAuthIdentity(claimant!.id, claimantEmail!);
      // A host role without a venue grants no access to another user's records
      // if the later ownership transaction fails.
      await promoteHostRole(claimant!.id, false, claimantEmail!);
    } catch {
      return { success: false, error: "The claimant's current verified account could not be confirmed. No ownership change was made." };
    }
  }

  const reviewHeaders = await headers();
  const reviewIp = (
    reviewHeaders.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ??
    reviewHeaders.get("x-real-ip") ??
    reviewHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    null
  )?.slice(0, 45) ?? null;
  const reviewUserAgent = reviewHeaders.get("user-agent")?.slice(0, 500) ?? null;

  try {
    await dbAtomic(async (tx) => {
      // Use the immutable request-to-venue pointer fetched above, but lock the
      // parent venue first. Submission locks venue -> user -> claim events;
      // approval must use venue -> request/review events -> user -> leads.
      const venueRows = await tx
        .select({
          id: venues.id,
          status: venues.status,
          ownerUid: venues.ownerUid,
          ownerEmail: venues.ownerEmail,
          ownerPhone: venues.ownerPhone,
          hostUpiId: venues.hostUpiId,
          deletedAt: venues.deletedAt,
        })
        .from(venues)
        .where(eq(venues.id, claimRequest!.venueId))
        .limit(1)
        .for("update");
      const venue = venueRows[0];
      if (!venue || !isVenueClaimable(venue)) {
        throw new VenueClaimWorkflowError("The listing is no longer eligible for an ownership claim.");
      }
      if (venue.ownerUid && venue.ownerUid === admin.uid) {
        throw new VenueClaimWorkflowError("An administrator cannot decide a claim on a listing they own.");
      }

      // Legacy host contact details make impersonation easier, so that
      // transfer needs two different administrators (lib/verification.ts).
      let secondReviewer: { id: string; email: string | null } | null = null;
      if (data.decision === "approved") {
        const resolved = await resolveSecondReviewer({
          firstReviewerUid: admin.uid,
          secondReviewerUid: data.secondReviewerUid ?? "",
          required: requiresDualReview({
            legacyContactPresent: Boolean(venue.ownerEmail || venue.ownerPhone || venue.hostUpiId),
          }),
        }, findActiveAdministrator);
        if (resolved.problem) throw new VenueClaimWorkflowError(resolved.problem);
        secondReviewer = resolved.reviewer;
      }

      const lockedRequestRows = await tx
        .select({
          id: moderationLogs.id,
          venueId: moderationLogs.docId,
          claimantUid: moderationLogs.authorUid,
          type: moderationLogs.type,
          decision: moderationLogs.decision,
          scores: moderationLogs.scores,
        })
        .from(moderationLogs)
        .where(eq(moderationLogs.id, data.requestId))
        .limit(1)
        .for("update");
      const lockedRequest = lockedRequestRows[0];
      if (
        !lockedRequest ||
        lockedRequest.venueId !== venue.id ||
        lockedRequest.type !== "venue_claim_request" ||
        lockedRequest.decision !== "submitted" ||
        !lockedRequest.claimantUid
      ) {
        throw new VenueClaimWorkflowError("The claim request is no longer reviewable.");
      }

      const priorReviews = await tx
        .select({ id: moderationLogs.id })
        .from(moderationLogs)
        .where(and(
          eq(moderationLogs.type, "venue_claim_review"),
          eq(moderationLogs.docId, data.requestId),
        ))
        .limit(1)
        .for("update");
      const lockedScores = (lockedRequest.scores ?? {}) as Record<string, unknown>;
      if (data.decision === "approved" && lockedScores.authorityRelationship !== "owner") {
        throw new VenueClaimWorkflowError("Only a legal property owner can receive owner-level listing access through this claim workflow. Please contact support for a separately reviewed delegation process.");
      }

      if (priorReviews.length > 0) throw new VenueClaimWorkflowError("This claim request has already been reviewed.");

      let lockedClaimant: { id: string; supabaseUid: string | null; name: string | null; deletedAt: Date | null } | null = null;
      if (data.decision === "approved") {
        const claimantRows = await tx
          .select({
            id: users.id,
            supabaseUid: users.supabaseUid,
            name: users.name,
            deletedAt: users.deletedAt,
          })
          .from(users)
          .where(eq(users.id, lockedRequest.claimantUid))
          .limit(1)
          .for("update");
        lockedClaimant = claimantRows[0] ?? null;
        if (
          !lockedClaimant ||
          lockedClaimant.deletedAt ||
          lockedClaimant.id !== lockedRequest.claimantUid ||
          lockedClaimant.supabaseUid !== lockedRequest.claimantUid
        ) {
          throw new VenueClaimWorkflowError("The claimant's canonical account changed during review. Reconcile the profile before approval.");
        }
      }

      if (data.decision === "approved") {
        const activeBookings = await tx
          .select({ id: bookings.id })
          .from(bookings)
          .where(and(
            eq(bookings.venueId, lockedRequest.venueId),
            inArray(bookings.status, [...ACTIVE_BOOKING_STATUSES]),
            isNull(bookings.deletedAt),
          ))
          .limit(1)
          .for("update");
        if (activeBookings.length > 0) {
          throw new VenueClaimWorkflowError("The listing has an active reservation. Resolve it before approving ownership.");
        }

        const activeLeads = await tx
          .select({ id: leads.id })
          .from(leads)
          .where(and(
            eq(leads.venueId, lockedRequest.venueId),
            inArray(leads.status, [...ACTIVE_LEAD_STATUSES]),
            isNull(leads.deletedAt),
          ))
          .limit(1)
          .for("update");
        if (activeLeads.length > 0) {
          throw new VenueClaimWorkflowError("The listing has an existing guest inquiry or quote. Reconcile it before approving ownership.");
        }

        const transferAt = new Date();
        // Old ownership, listing and inspection labels belong to the previous
        // operator. Revoke them; the new owner needs a fresh review.
        await tx.update(venueVerifications).set({
          status: "revoked",
          updatedAt: transferAt,
        }).where(and(
          eq(venueVerifications.venueId, lockedRequest.venueId),
          eq(venueVerifications.status, "approved"),
          inArray(venueVerifications.fact, factsResetOnOwnershipTransfer()),
        ));

        await tx.update(venues).set({
          ownerUid: lockedRequest.claimantUid,
          ownerEmail: claimantEmail!,
          ownerName: lockedClaimant!.name ?? claimantEmail!.split("@")[0],
          // Do not transfer legacy contact or payout details to a new owner.
          ownerPhone: null,
          hostUpiId: null,
          status: "pending",
          verified: false,
          updatedAt: transferAt,
        }).where(eq(venues.id, lockedRequest.venueId));
      }

      let ownershipVerificationId: string | null = null;
      let ownershipRecheckAt: Date | null = null;
      if (data.decision === "approved") {
        const decidedAt = new Date();
        ownershipVerificationId = generateId("vverif");
        ownershipRecheckAt = recheckDateFor("ownership_authority", decidedAt);
        await tx.insert(venueVerifications).values({
          id: ownershipVerificationId,
          venueId: lockedRequest.venueId,
          fact: "ownership_authority",
          status: "approved",
          evidenceType: data.evidenceType || null,
          caseReference: data.evidenceReference || null,
          reviewerUid: admin.uid,
          reviewerEmail: admin.email ?? null,
          reviewedAt: decidedAt,
          decisionReason: data.reason,
          recheckAt: ownershipRecheckAt,
          secondReviewerUid: secondReviewer?.id ?? null,
          secondReviewedAt: secondReviewer ? decidedAt : null,
          createdAt: decidedAt,
          updatedAt: decidedAt,
        });
      }

      await tx.insert(moderationLogs).values({
        id: generateId("claimreview"),
        type: "venue_claim_review",
        docId: data.requestId,
        authorUid: admin.uid,
        decision: data.decision,
        reason: data.reason,
        scores: {
          venueId: lockedRequest.venueId,
          claimantUid: lockedRequest.claimantUid,
          evidenceReference: data.decision === "approved" ? data.evidenceReference : null,
          evidenceType: data.decision === "approved" ? data.evidenceType || null : null,
          evidenceReviewed: data.decision === "approved" ? data.evidenceReviewed : false,
          verificationId: ownershipVerificationId,
          dualReview: Boolean(secondReviewer),
          secondReviewerUid: secondReviewer?.id ?? null,
          schemaVersion: 2,
        },
      });

      // Ownership decision, moderation event and privileged audit trail are
      // one transaction; any failure rolls back the entire approval/rejection.
      await tx.insert(auditLog).values({
        id: generateId("audit"),
        actorUid: admin.uid,
        actorEmail: admin.email ?? null,
        action: data.decision === "approved" ? "venue.claim.approved" : "venue.claim.rejected",
        targetType: "venue",
        targetId: lockedRequest.venueId,
        ip: reviewIp,
        userAgent: reviewUserAgent,
        metadata: {
          requestId: data.requestId,
          claimantUid: lockedRequest.claimantUid,
          evidenceReference: data.decision === "approved" ? data.evidenceReference : null,
          evidenceType: data.decision === "approved" ? data.evidenceType || null : null,
          evidenceReviewed: data.decision === "approved" ? data.evidenceReviewed : false,
          verificationId: ownershipVerificationId,
          recheckAt: ownershipRecheckAt ? ownershipRecheckAt.toISOString() : null,
          dualReview: Boolean(secondReviewer),
          secondReviewerUid: secondReviewer?.id ?? null,
          legacyContactCleared: data.decision === "approved",
          ownershipTransferred: data.decision === "approved",
          publicationStatus: data.decision === "approved" ? "pending" : null,
        },
      });
    });

    // Notifications are post-commit best-effort. A mail/inbox outage must not
    // make a completed approval look failed to the administrator.
    try {
      if (data.decision === "approved") {
        await dispatchNotification({
          uid: claimRequest.claimantUid,
          type: "general",
          title: "Venue claim approved",
          message: "Your claim was approved after evidence review. The listing remains unpublished until its separate publication review is complete.",
          link: "/host",
          venueId: claimRequest.venueId,
        });
      } else {
        await dispatchNotification({
          uid: claimRequest.claimantUid,
          type: "general",
          title: "Venue claim request declined",
          message: "Your claim request was not approved. Contact Citiviser support for the decision details.",
          link: "/contact",
          venueId: claimRequest.venueId,
        });
      }
    } catch (notificationError) {
      console.error(
        "[venueClaims] post-commit notification failed:",
        notificationError instanceof Error ? notificationError.name : "UnknownError",
      );
    }

    if (data.decision === "approved") {
      safelyRevalidateClaimPaths(["/", "/venues", "/host"]);
      // The listing page and its city hub are ISR; drop the cached copies so
      // the new claim state is visible at once.
      await revalidateVenueSurfaces(claimRequest.venueId);
    }
    safelyRevalidateClaimPaths(["/admin/venue-claims", "/admin"]);
    return { success: true, data: { venueId: claimRequest.venueId } };
  } catch (error) {
    return { success: false, error: errorMessage(error, "The claim decision could not be completed.") };
  }
}
