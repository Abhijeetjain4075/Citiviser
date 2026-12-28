"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { dbAtomic, getDb } from "@/db/client";
import { auditLog, venueTrustCases, venueVerifications, venues } from "@/db/schema";
import { authorizeAdmin } from "@/lib/adminAuthorization";
import { requireAuth } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rateLimit";
import { generateId } from "@/lib/id";
import { auditTx } from "@/lib/audit";
import { revalidateVenueSurfaces } from "@/lib/revalidateVenue";
import { findActiveAdministrator, getVenueTrustContext } from "@/db/repo/venueVerification";
import {
  VERIFICATION_FACT_KEYS,
  VERIFICATION_FACTS,
  factsResetOnOwnershipTransfer,
  isValidCaseReference,
  recheckDateFor,
  requiresDualReview,
  resolveSecondReviewer,
  verificationApprovalProblem,
  type VerificationFactKey,
} from "@/lib/verification";
import type { ActionResult } from "@/types";

class TrustWorkflowError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TrustWorkflowError";
  }
}

function failure(error: unknown, fallback: string): ActionResult<never> {
  return {
    success: false,
    error: error instanceof TrustWorkflowError ? error.message : fallback,
  };
}

async function requestContext() {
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

const DecisionSchema = z.object({
  venueId: z.string().trim().min(1).max(120),
  fact: z.enum(VERIFICATION_FACT_KEYS),
  decision: z.enum(["approved", "rejected", "revoked"]),
  evidenceType: z.string().trim().max(64).optional().or(z.literal("")),
  caseReference: z.string().trim().max(160).optional().or(z.literal("")),
  reason: z.string().trim().min(20).max(1200),
  evidenceReviewed: z.boolean(),
  conflictDeclared: z.boolean(),
  secondReviewerUid: z.string().trim().max(128).optional().or(z.literal("")),
});

/**
 * Record one administrator decision about one verification fact.
 *
 * Citiviser never accepts a document upload here. The administrator records
 * the evidence TYPE and the internal CASE REFERENCE held in the restricted
 * case system. Approval stores reviewer, date, rationale, evidence type and a
 * recheck date. Payment and email facts cannot be approved by a human.
 */
export async function recordVerificationDecision(
  formData: FormData,
): Promise<ActionResult<{ verificationId: string; venueId: string }>> {
  let admin;
  try {
    admin = (await authorizeAdmin({ risk: "high" })).caller;
  } catch (error) {
    const message = error instanceof Error && /multi-factor/i.test(error.message)
      ? error.message
      : "Administrator access is required.";
    return { success: false, error: message };
  }

  const parsed = DecisionSchema.safeParse({
    venueId: formData.get("venueId")?.toString() ?? "",
    fact: formData.get("fact")?.toString() ?? "",
    decision: formData.get("decision")?.toString() ?? "",
    evidenceType: formData.get("evidenceType")?.toString() ?? "",
    caseReference: formData.get("caseReference")?.toString() ?? "",
    reason: formData.get("reason")?.toString() ?? "",
    evidenceReviewed: formData.get("evidenceReviewed") === "on",
    conflictDeclared: formData.get("conflictDeclared") === "on",
    secondReviewerUid: formData.get("secondReviewerUid")?.toString() ?? "",
  });
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid verification decision." };
  }
  const data = parsed.data;
  const fact = data.fact as VerificationFactKey;
  const definition = VERIFICATION_FACTS[fact];

  if (data.decision === "approved") {
    const problem = verificationApprovalProblem({
      fact,
      evidenceType: data.evidenceType,
      caseReference: data.caseReference,
      evidenceReviewed: data.evidenceReviewed,
      conflictDeclared: data.conflictDeclared,
      reason: data.reason,
    });
    if (problem) return { success: false, error: problem };
  }

  let venue;
  try {
    venue = await getVenueTrustContext(data.venueId);
  } catch {
    return { success: false, error: "The listing could not be loaded. Please retry." };
  }
  if (!venue || venue.deletedAt) {
    return { success: false, error: "The listing was not found." };
  }
  if (venue.ownerUid && venue.ownerUid === admin.uid) {
    return { success: false, error: "An administrator cannot record a verification decision on a listing they own." };
  }

  let secondReviewer: { id: string; email: string | null } | null = null;
  if (data.decision === "approved") {
    const resolved = await resolveSecondReviewer({
      firstReviewerUid: admin.uid,
      secondReviewerUid: data.secondReviewerUid ?? "",
      required: requiresDualReview({
        legacyContactPresent: Boolean(venue.ownerEmail || venue.ownerPhone || venue.hostUpiId),
      }),
    }, findActiveAdministrator);
    if (resolved.problem) return { success: false, error: resolved.problem };
    secondReviewer = resolved.reviewer;
  }

  const now = new Date();
  const verificationId = generateId("vverif");
  const recheckAt = data.decision === "approved" ? recheckDateFor(fact, now) : null;
  const { ip, userAgent } = await requestContext();

  try {
    await dbAtomic(async (tx) => {
      // Lock the parent listing so a simultaneous ownership transfer cannot
      // leave a fresh label attached to an owner who no longer owns it.
      const lockedRows = await tx
        .select({
          id: venues.id,
          ownerUid: venues.ownerUid,
          deletedAt: venues.deletedAt,
        })
        .from(venues)
        .where(eq(venues.id, data.venueId))
        .limit(1)
        .for("update");
      const locked = lockedRows[0];
      if (!locked || locked.deletedAt) {
        throw new TrustWorkflowError("The listing was not found.");
      }
      if (locked.ownerUid && locked.ownerUid === admin.uid) {
        throw new TrustWorkflowError("An administrator cannot record a verification decision on a listing they own.");
      }

      if (data.decision === "approved") {
        // A new approval replaces the previous approval for the same fact.
        await tx
          .update(venueVerifications)
          .set({ status: "revoked", updatedAt: now })
          .where(and(
            eq(venueVerifications.venueId, data.venueId),
            eq(venueVerifications.fact, fact),
            eq(venueVerifications.status, "approved"),
          ));
      }

      await tx.insert(venueVerifications).values({
        id: verificationId,
        venueId: data.venueId,
        fact,
        status: data.decision,
        evidenceType: data.decision === "approved" ? data.evidenceType || null : null,
        caseReference: data.decision === "approved" ? data.caseReference || null : null,
        reviewerUid: admin.uid,
        reviewerEmail: admin.email ?? null,
        reviewedAt: now,
        decisionReason: data.reason,
        recheckAt,
        secondReviewerUid: secondReviewer?.id ?? null,
        secondReviewedAt: secondReviewer ? now : null,
        createdAt: now,
        updatedAt: now,
      });

      await auditTx(tx, {
        actor: { uid: admin.uid, email: admin.email ?? undefined },
        action: `venue.verification.${data.decision}`,
        target: { type: "venue", id: data.venueId },
        ip,
        userAgent,
        metadata: {
          verificationId,
          fact,
          evidenceType: data.decision === "approved" ? data.evidenceType || null : null,
          caseReference: data.decision === "approved" ? data.caseReference || null : null,
          reviewerRole: definition.reviewerRole,
          recheckAt: recheckAt ? recheckAt.toISOString() : null,
          dualReview: Boolean(secondReviewer),
          secondReviewerUid: secondReviewer?.id ?? null,
          publicLabelApplied: data.decision === "approved",
          publicationChanged: false,
        },
      });
    });
  } catch (error) {
    return failure(error, "The verification decision could not be saved.");
  }

  revalidatePath("/admin/trust");
  revalidatePath("/admin/venue-claims");
  if (data.decision === "approved") {
    await revalidateVenueSurfaces(data.venueId);
  }
  return { success: true, data: { verificationId, venueId: data.venueId } };
}

/**
 * Return a restricted case reference to an administrator and write an access
 * audit row. The queue itself never selects the reference.
 */
export async function revealEvidenceReference(
  recordId: string,
): Promise<ActionResult<{ caseReference: string; evidenceType: string | null }>> {
  let admin;
  try {
    admin = (await authorizeAdmin({ risk: "moderate" })).caller;
  } catch {
    return { success: false, error: "Administrator access is required." };
  }
  if (!recordId || recordId.length > 120) {
    return { success: false, error: "Invalid verification record." };
  }

  const rows = await getDb()
    .select({
      id: venueVerifications.id,
      venueId: venueVerifications.venueId,
      fact: venueVerifications.fact,
      caseReference: venueVerifications.caseReference,
      evidenceType: venueVerifications.evidenceType,
    })
    .from(venueVerifications)
    .where(eq(venueVerifications.id, recordId))
    .limit(1);
  const record = rows[0];
  if (!record || !record.caseReference) {
    return { success: false, error: "No retained case reference exists for this record." };
  }

  const { ip, userAgent } = await requestContext();
  try {
    await getDb().insert(auditLog).values({
      id: generateId("audit"),
      actorUid: admin.uid,
      actorEmail: admin.email ?? null,
      action: "venue.verification.evidence_accessed",
      targetType: "venue",
      targetId: record.venueId,
      ip,
      userAgent,
      metadata: {
        verificationId: record.id,
        fact: record.fact,
        evidenceType: record.evidenceType,
        accessReason: "administrator_case_review",
      },
    });
  } catch {
    return { success: false, error: "Evidence access was not logged, so the reference stays hidden. Please retry." };
  }

  return {
    success: true,
    data: { caseReference: record.caseReference, evidenceType: record.evidenceType },
  };
}

const SuspendSchema = z.object({
  venueId: z.string().trim().min(1).max(120),
  reason: z.string().trim().min(20).max(500),
  caseReference: z.string().trim().max(160).optional().or(z.literal("")),
});

/**
 * Suspend a suspicious listing. Public visibility stops immediately, but every
 * verification row, moderation event and audit row is preserved.
 */
export async function suspendVenueForTrust(
  formData: FormData,
): Promise<ActionResult<{ venueId: string; caseId: string }>> {
  let admin;
  try {
    admin = (await authorizeAdmin({ risk: "high" })).caller;
  } catch {
    return { success: false, error: "Administrator access is required." };
  }

  const parsed = SuspendSchema.safeParse({
    venueId: formData.get("venueId")?.toString() ?? "",
    reason: formData.get("reason")?.toString() ?? "",
    caseReference: formData.get("caseReference")?.toString() ?? "",
  });
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid suspension." };
  }
  const data = parsed.data;
  if (data.caseReference && !isValidCaseReference(data.caseReference)) {
    return { success: false, error: "Use a 6–160 character evidence/case reference, not a link." };
  }

  const caseId = generateId("trustcase");
  const now = new Date();
  const { ip, userAgent } = await requestContext();

  try {
    await dbAtomic(async (tx) => {
      const rows = await tx
        .select({
          id: venues.id,
          status: venues.status,
          verified: venues.verified,
          deletedAt: venues.deletedAt,
        })
        .from(venues)
        .where(eq(venues.id, data.venueId))
        .limit(1)
        .for("update");
      const venue = rows[0];
      if (!venue || venue.deletedAt) {
        throw new TrustWorkflowError("The listing was not found.");
      }

      await tx.update(venues).set({
        status: "inactive",
        verified: false,
        updatedAt: now,
      }).where(eq(venues.id, data.venueId));

      await tx.insert(venueTrustCases).values({
        id: caseId,
        venueId: data.venueId,
        kind: "suspension",
        status: "under_review",
        openedByUid: admin.uid,
        summary: data.reason,
        assignedReviewerUid: admin.uid,
        openedAt: now,
        createdAt: now,
        updatedAt: now,
      });

      await auditTx(tx, {
        actor: { uid: admin.uid, email: admin.email ?? undefined },
        action: "venue.trust.suspended",
        target: { type: "venue", id: data.venueId },
        ip,
        userAgent,
        metadata: {
          caseId,
          caseReference: data.caseReference || null,
          reason: data.reason,
          previousStatus: venue.status,
          previousVerified: venue.verified,
          evidenceRetained: true,
        },
      });
    });
  } catch (error) {
    return failure(error, "The listing could not be suspended.");
  }

  await revalidateVenueSurfaces(data.venueId);
  revalidatePath("/admin/trust");
  return { success: true, data: { venueId: data.venueId, caseId } };
}

const AppealSchema = z.object({
  venueId: z.string().trim().min(1).max(120),
  kind: z.enum(["appeal", "dispute"]),
  summary: z.string().trim().min(20).max(500),
});

/**
 * A host appeal or a guest dispute. It never uploads documents and never
 * changes the listing; an administrator resolves the case.
 */
export async function openVenueTrustCase(
  formData: FormData,
): Promise<ActionResult<{ caseId: string }>> {
  let caller;
  try {
    caller = await requireAuth();
  } catch {
    return { success: false, error: "Sign in to open a trust case." };
  }
  if (!caller.email || !caller.emailVerified) {
    return { success: false, error: "Verify your email address before opening a trust case." };
  }

  const parsed = AppealSchema.safeParse({
    venueId: formData.get("venueId")?.toString() ?? "",
    kind: formData.get("kind")?.toString() ?? "",
    summary: formData.get("summary")?.toString() ?? "",
  });
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid trust case." };
  }
  const data = parsed.data;

  const limit = await checkRateLimit({
    key: `venue:trust-case:user:${caller.uid}`,
    max: 3,
    windowMs: 60 * 60 * 1000,
    failClosed: true,
  });
  if (!limit.allowed) {
    return {
      success: false,
      error: limit.backendUnavailable
        ? "Trust cases are temporarily unavailable. Please retry shortly."
        : "You have reached the trust-case limit. Please try again later.",
    };
  }

  let venue;
  try {
    venue = await getVenueTrustContext(data.venueId);
  } catch {
    return { success: false, error: "The listing could not be loaded. Please retry." };
  }
  if (!venue || venue.deletedAt) {
    return { success: false, error: "The listing was not found." };
  }
  if (venue.ownerUid !== caller.uid && !caller.isAdmin) {
    return { success: false, error: "Only the listing owner or Citiviser support can open this case." };
  }

  const caseId = generateId("trustcase");
  const now = new Date();
  const { ip, userAgent } = await requestContext();

  try {
    const db = getDb();
    await db.insert(venueTrustCases).values({
      id: caseId,
      venueId: data.venueId,
      kind: data.kind,
      status: "open",
      openedByUid: caller.uid,
      summary: data.summary,
      openedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    const inserted = await db.insert(auditLog).values({
      id: generateId("audit"),
      actorUid: caller.uid,
      actorEmail: caller.email ?? null,
      action: "venue.trust.case_opened",
      targetType: "venue",
      targetId: data.venueId,
      ip,
      userAgent,
      metadata: { caseId, kind: data.kind, status: "open" },
    });
    void inserted;
  } catch {
    return { success: false, error: "The trust case could not be opened." };
  }

  revalidatePath("/admin/trust");
  revalidatePath("/host/trust");
  return { success: true, data: { caseId } };
}

const ResolveSchema = z.object({
  caseId: z.string().trim().min(8).max(120),
  outcome: z.enum(["upheld", "rejected"]),
  reason: z.string().trim().min(20).max(1200),
  reinstate: z.boolean(),
});

/**
 * Resolve an appeal, dispute or suspension. Reinstatement returns the listing
 * to pending review with no verified badge; no old label is reactivated.
 */
export async function resolveVenueTrustCase(
  formData: FormData,
): Promise<ActionResult<{ caseId: string; venueId: string }>> {
  let admin;
  try {
    admin = (await authorizeAdmin({ risk: "high" })).caller;
  } catch {
    return { success: false, error: "Administrator access is required." };
  }

  const parsed = ResolveSchema.safeParse({
    caseId: formData.get("caseId")?.toString() ?? "",
    outcome: formData.get("outcome")?.toString() ?? "",
    reason: formData.get("reason")?.toString() ?? "",
    reinstate: formData.get("reinstate") === "on",
  });
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid case resolution." };
  }
  const data = parsed.data;
  const now = new Date();
  const { ip, userAgent } = await requestContext();
  let resolvedVenueId = "";

  try {
    await dbAtomic(async (tx) => {
      const rows = await tx
        .select({
          id: venueTrustCases.id,
          venueId: venueTrustCases.venueId,
          status: venueTrustCases.status,
          kind: venueTrustCases.kind,
        })
        .from(venueTrustCases)
        .where(eq(venueTrustCases.id, data.caseId))
        .limit(1)
        .for("update");
      const trustCase = rows[0];
      if (!trustCase) throw new TrustWorkflowError("The trust case was not found.");
      resolvedVenueId = trustCase.venueId;
      if (["upheld", "rejected", "withdrawn"].includes(trustCase.status)) {
        throw new TrustWorkflowError("This trust case is already closed.");
      }

      await tx.update(venueTrustCases).set({
        status: data.outcome,
        resolutionReason: data.reason,
        assignedReviewerUid: admin.uid,
        resolvedAt: now,
        updatedAt: now,
      }).where(eq(venueTrustCases.id, trustCase.id));

      if (data.reinstate) {
        await tx.update(venues).set({
          status: "pending",
          verified: false,
          updatedAt: now,
        }).where(and(eq(venues.id, trustCase.venueId), isNull(venues.deletedAt)));

        // Old approvals stay revoked: reinstatement never restores a label.
        await tx.update(venueVerifications).set({
          status: "revoked",
          updatedAt: now,
        }).where(and(
          eq(venueVerifications.venueId, trustCase.venueId),
          eq(venueVerifications.status, "approved"),
          inArray(venueVerifications.fact, factsResetOnOwnershipTransfer()),
        ));
      }

      await auditTx(tx, {
        actor: { uid: admin.uid, email: admin.email ?? undefined },
        action: "venue.trust.case_resolved",
        target: { type: "venue", id: trustCase.venueId },
        ip,
        userAgent,
        metadata: {
          caseId: trustCase.id,
          kind: trustCase.kind,
          outcome: data.outcome,
          reinstated: data.reinstate,
          publicationStatus: data.reinstate ? "pending" : null,
          evidenceRetained: true,
        },
      });
    });
  } catch (error) {
    return failure(error, "The trust case could not be resolved.");
  }

  revalidatePath("/admin/trust");
  return { success: true, data: { caseId: data.caseId, venueId: resolvedVenueId } };
}


