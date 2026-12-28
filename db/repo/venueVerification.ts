// db/repo/venueVerification.ts
//
// Reads and writes for the trust taxonomy. All writes belong to a single
// transaction in app/actions/venueTrust.ts or app/actions/venueClaims.ts so the
// decision, its moderation event and its audit row commit together.

import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { users, venueTrustCases, venueVerifications, venues } from "@/db/schema";

export interface VenueTrustContext {
  id: string;
  propertyName: string;
  status: string;
  ownerUid: string | null;
  ownerEmail: string | null;
  ownerPhone: string | null;
  hostUpiId: string | null;
  verified: boolean;
  deletedAt: Date | null;
}

export async function getVenueTrustContext(venueId: string): Promise<VenueTrustContext | null> {
  const rows = await getDb()
    .select({
      id: venues.id,
      propertyName: venues.propertyName,
      status: venues.status,
      ownerUid: venues.ownerUid,
      ownerEmail: venues.ownerEmail,
      ownerPhone: venues.ownerPhone,
      hostUpiId: venues.hostUpiId,
      verified: venues.verified,
      deletedAt: venues.deletedAt,
    })
    .from(venues)
    .where(eq(venues.id, venueId))
    .limit(1);
  return rows[0] ?? null;
}

export interface VerificationRecordView {
  id: string;
  venueId: string;
  venueName: string;
  fact: string;
  status: string;
  evidenceType: string | null;
  reviewerUid: string | null;
  reviewerEmail: string | null;
  reviewedAt: Date | null;
  decisionReason: string | null;
  recheckAt: Date | null;
  secondReviewerUid: string | null;
  evidencePurgedAt: Date | null;
  hasCaseReference: boolean;
  createdAt: Date;
}

/**
 * Administrator queue. The case reference is replaced by a boolean: an
 * administrator must request it through the audited reveal action.
 */
export async function listVerificationRecords(limit = 100): Promise<VerificationRecordView[]> {
  const db = getDb();
  const rows = await db
    .select({
      id: venueVerifications.id,
      venueId: venueVerifications.venueId,
      venueName: venues.propertyName,
      fact: venueVerifications.fact,
      status: venueVerifications.status,
      evidenceType: venueVerifications.evidenceType,
      reviewerUid: venueVerifications.reviewerUid,
      reviewerEmail: venueVerifications.reviewerEmail,
      reviewedAt: venueVerifications.reviewedAt,
      decisionReason: venueVerifications.decisionReason,
      recheckAt: venueVerifications.recheckAt,
      secondReviewerUid: venueVerifications.secondReviewerUid,
      evidencePurgedAt: venueVerifications.evidencePurgedAt,
      hasCaseReference: sql<boolean>`${venueVerifications.caseReference} IS NOT NULL`,
      createdAt: venueVerifications.createdAt,
    })
    .from(venueVerifications)
    .innerJoin(venues, eq(venues.id, venueVerifications.venueId))
    .orderBy(desc(venueVerifications.createdAt))
    .limit(Math.max(1, Math.min(limit, 500)));
  return rows;
}

export interface TrustCaseView {
  id: string;
  venueId: string;
  venueName: string;
  kind: string;
  status: string;
  summary: string;
  openedByUid: string | null;
  assignedReviewerUid: string | null;
  resolutionReason: string | null;
  openedAt: Date;
  resolvedAt: Date | null;
}

export async function listTrustCases(limit = 100): Promise<TrustCaseView[]> {
  return getDb()
    .select({
      id: venueTrustCases.id,
      venueId: venueTrustCases.venueId,
      venueName: venues.propertyName,
      kind: venueTrustCases.kind,
      status: venueTrustCases.status,
      summary: venueTrustCases.summary,
      openedByUid: venueTrustCases.openedByUid,
      assignedReviewerUid: venueTrustCases.assignedReviewerUid,
      resolutionReason: venueTrustCases.resolutionReason,
      openedAt: venueTrustCases.openedAt,
      resolvedAt: venueTrustCases.resolvedAt,
    })
    .from(venueTrustCases)
    .innerJoin(venues, eq(venues.id, venueTrustCases.venueId))
    .orderBy(desc(venueTrustCases.createdAt))
    .limit(Math.max(1, Math.min(limit, 500)));
}

/**
 * Browser-safe facts for the public listing page. Never selects the reviewer,
 * decision reason, evidence type or case reference.
 */
export async function listApprovedPublicVerifications(venueId: string): Promise<Array<{
  fact: string;
  status: string;
  reviewedAt: Date | null;
  recheckAt: Date | null;
}>> {
  return getDb()
    .select({
      fact: venueVerifications.fact,
      status: venueVerifications.status,
      reviewedAt: venueVerifications.reviewedAt,
      recheckAt: venueVerifications.recheckAt,
    })
    .from(venueVerifications)
    .where(and(
      eq(venueVerifications.venueId, venueId),
      eq(venueVerifications.status, "approved"),
    ))
    .orderBy(desc(venueVerifications.reviewedAt));
}

/** Two-person rule support: find an eligible second administrator. */
export async function findActiveAdministrator(uid: string): Promise<{
  id: string;
  email: string | null;
} | null> {
  if (!uid) return null;
  const rows = await getDb()
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(and(eq(users.id, uid), eq(users.isAdmin, true), isNull(users.deletedAt)))
    .limit(1);
  return rows[0] ?? null;
}


export async function listVenueOptions(limit = 100): Promise<Array<{
  id: string;
  propertyName: string;
  status: string;
  ownerUid: string | null;
}>> {
  return getDb()
    .select({
      id: venues.id,
      propertyName: venues.propertyName,
      status: venues.status,
      ownerUid: venues.ownerUid,
    })
    .from(venues)
    .where(isNull(venues.deletedAt))
    .orderBy(desc(venues.createdAt))
    .limit(Math.max(1, Math.min(limit, 300)));
}
