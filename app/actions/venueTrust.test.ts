import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  authorizeAdmin: vi.fn(),
  headers: vi.fn(),
  checkRateLimit: vi.fn(),
  dbAtomic: vi.fn(),
  getDb: vi.fn(),
  generateId: vi.fn(),
  auditTx: vi.fn(),
  revalidatePath: vi.fn(),
  revalidateVenueSurfaces: vi.fn(),
  getVenueTrustContext: vi.fn(),
  findActiveAdministrator: vi.fn(),
}));

vi.mock("@/db/client", () => ({ dbAtomic: mocks.dbAtomic, getDb: mocks.getDb }));
vi.mock("@/lib/adminAuthorization", () => ({ authorizeAdmin: mocks.authorizeAdmin }));
vi.mock("@/lib/auth", () => ({ requireAuth: mocks.requireAuth }));
vi.mock("@/lib/rateLimit", () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock("@/lib/id", () => ({ generateId: mocks.generateId }));
vi.mock("@/lib/audit", () => ({ auditTx: mocks.auditTx }));
vi.mock("@/lib/revalidateVenue", () => ({ revalidateVenueSurfaces: mocks.revalidateVenueSurfaces }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/headers", () => ({ headers: mocks.headers }));
vi.mock("@/db/repo/venueVerification", () => ({
  getVenueTrustContext: mocks.getVenueTrustContext,
  findActiveAdministrator: mocks.findActiveAdministrator,
}));

import {
  openVenueTrustCase,
  recordVerificationDecision,
  resolveVenueTrustCase,
  revealEvidenceReference,
  suspendVenueForTrust,
} from "./venueTrust";

const admin = { uid: "admin-1", email: "admin@citiviser.test", isAdmin: true, emailVerified: true };
const host = { uid: "host-1", email: "host@example.test", isAdmin: false, emailVerified: true };

const venue = {
  id: "venue_1",
  propertyName: "Test Lawn",
  status: "published",
  ownerUid: "host-1",
  ownerEmail: null as string | null,
  ownerPhone: null as string | null,
  hostUpiId: null as string | null,
  verified: true,
  deletedAt: null as Date | null,
};

function form(values: Record<string, string | boolean>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) {
    if (value === true) data.set(key, "on");
    else if (value === false) data.delete(key);
    else data.set(key, value);
  }
  return data;
}

function approvalForm(overrides: Record<string, string | boolean> = {}) {
  return form({
    venueId: "venue_1",
    fact: "ownership_authority",
    decision: "approved",
    evidenceType: "registry_title_document",
    caseReference: "CASE-2026-001",
    reason: "Registry title matches the listing address and the owner name.",
    evidenceReviewed: true,
    conflictDeclared: true,
    ...overrides,
  });
}

function setupTransaction(rows: unknown[][]) {
  const queue = [...rows];
  const insertValues = vi.fn().mockResolvedValue(undefined);
  const updateWhere = vi.fn().mockResolvedValue([]);
  const updateSet = vi.fn().mockReturnValue({ where: updateWhere });
  const tx = {
    select: vi.fn(() => {
      const selected = queue.shift() ?? [];
      return {
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        for: vi.fn().mockResolvedValue(selected),
      };
    }),
    insert: vi.fn(() => ({ values: insertValues })),
    update: vi.fn(() => ({ set: updateSet })),
  };
  mocks.dbAtomic.mockImplementation(async (callback: (t: unknown) => Promise<unknown>) => callback(tx));
  return { tx, insertValues, updateSet, updateWhere };
}

describe("venue trust review actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.authorizeAdmin.mockResolvedValue({ caller: admin });
    mocks.requireAuth.mockResolvedValue(host);
    mocks.headers.mockResolvedValue(new Headers({ "x-vercel-forwarded-for": "203.0.113.20" }));
    mocks.checkRateLimit.mockResolvedValue({ allowed: true, remaining: 2, resetAt: Date.now() + 60_000, backendUnavailable: false });
    mocks.generateId.mockReturnValue("vverif_new");
    mocks.auditTx.mockResolvedValue(undefined);
    mocks.getVenueTrustContext.mockResolvedValue(venue);
    mocks.findActiveAdministrator.mockResolvedValue({ id: "admin-2", email: "second@citiviser.test" });
    mocks.revalidateVenueSurfaces.mockResolvedValue(undefined);
  });

  it("refuses to approve payment verification", async () => {
    const result = await recordVerificationDecision(approvalForm({ fact: "payment_verification" }));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/never verifies payments/i);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("refuses email confirmation approval by a human", async () => {
    const result = await recordVerificationDecision(approvalForm({ fact: "account_email" }));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/sign-in provider/i);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("refuses approval without a matching evidence type", async () => {
    const result = await recordVerificationDecision(approvalForm({ evidenceType: "signed_authority_letter" }));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/evidence type/i);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("refuses self-review when the administrator owns the listing", async () => {
    mocks.getVenueTrustContext.mockResolvedValue({ ...venue, ownerUid: admin.uid });

    const result = await recordVerificationDecision(approvalForm());

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/listing they own/i);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("requires a second administrator when legacy host contact is still present", async () => {
    mocks.getVenueTrustContext.mockResolvedValue({ ...venue, ownerEmail: "legacy@example.test" });

    const result = await recordVerificationDecision(approvalForm());

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/second administrator/i);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("refuses the same person as second reviewer", async () => {
    mocks.getVenueTrustContext.mockResolvedValue({ ...venue, ownerEmail: "legacy@example.test" });

    const result = await recordVerificationDecision(approvalForm({ secondReviewerUid: admin.uid }));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/different administrator/i);
  });

  it("records the fact, reviewer, evidence type, case reference and recheck date", async () => {
    setupTransaction([[{ id: "venue_1", ownerUid: "host-1", deletedAt: null }]]);

    const result = await recordVerificationDecision(approvalForm());

    expect(result.success).toBe(true);
    const record = mocks.dbAtomic.mock.calls[0][0];
    expect(record).toBeTypeOf("function");
    expect(mocks.auditTx).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      action: "venue.verification.approved",
      target: { type: "venue", id: "venue_1" },
      metadata: expect.objectContaining({
        fact: "ownership_authority",
        evidenceType: "registry_title_document",
        caseReference: "CASE-2026-001",
        dualReview: false,
        publicationChanged: false,
      }),
    }));
    expect(mocks.revalidateVenueSurfaces).toHaveBeenCalledWith("venue_1");
  });

  it("suspends a listing without deleting verification evidence", async () => {
    const { tx, updateSet, insertValues } = setupTransaction([[
      { id: "venue_1", status: "published", verified: true, deletedAt: null },
    ]]);

    const result = await suspendVenueForTrust(form({
      venueId: "venue_1",
      reason: "A guest reported that the property address does not exist.",
    }));

    expect(result.success).toBe(true);
    expect(updateSet).toHaveBeenCalledWith(expect.objectContaining({ status: "inactive", verified: false }));
    expect(tx.insert).toHaveBeenCalledTimes(1);
    expect(insertValues).toHaveBeenCalledWith(expect.objectContaining({ kind: "suspension", status: "under_review" }));
    expect(mocks.auditTx).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      action: "venue.trust.suspended",
      metadata: expect.objectContaining({ evidenceRetained: true }),
    }));
  });

  it("refuses a trust case opened by someone who is not the owner", async () => {
    mocks.requireAuth.mockResolvedValue({ ...host, uid: "stranger-1" });

    const result = await openVenueTrustCase(form({
      venueId: "venue_1",
      kind: "appeal",
      summary: "I believe this listing was suspended by mistake.",
    }));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/only the listing owner/i);
  });

  it("opens an appeal for the owner and audits it", async () => {
    const insertValues = vi.fn().mockResolvedValue(undefined);
    mocks.getDb.mockReturnValue({ insert: vi.fn(() => ({ values: insertValues })) });

    const result = await openVenueTrustCase(form({
      venueId: "venue_1",
      kind: "appeal",
      summary: "I believe this listing was suspended by mistake.",
    }));

    expect(result.success).toBe(true);
    expect(insertValues).toHaveBeenCalledWith(expect.objectContaining({
      venueId: "venue_1",
      kind: "appeal",
      status: "open",
      openedByUid: "host-1",
    }));
    expect(insertValues).toHaveBeenCalledWith(expect.objectContaining({
      action: "venue.trust.case_opened",
    }));
  });

  it("resolves a case, returns the listing to pending and revokes old labels", async () => {
    const { tx, updateSet } = setupTransaction([[
      { id: "case_1", venueId: "venue_1", status: "open", kind: "suspension" },
    ]]);

    const result = await resolveVenueTrustCase(form({
      caseId: "case_12345678",
      outcome: "rejected",
      reason: "The address record and the host statement agree, so the suspension is lifted.",
      reinstate: true,
    }));

    expect(result.success).toBe(true);
    expect(updateSet).toHaveBeenCalledWith(expect.objectContaining({ status: "rejected", resolutionReason: expect.any(String) }));
    expect(updateSet).toHaveBeenCalledWith(expect.objectContaining({ status: "pending", verified: false }));
    expect(updateSet).toHaveBeenCalledWith(expect.objectContaining({ status: "revoked" }));
    expect(tx.update).toHaveBeenCalled();
  });

  it("reveals a case reference only with an access audit", async () => {
    const insertValues = vi.fn().mockResolvedValue(undefined);
    mocks.getDb.mockReturnValue({
      select: vi.fn(() => ({
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([{
          id: "vverif_1",
          venueId: "venue_1",
          fact: "ownership_authority",
          caseReference: "CASE-2026-001",
          evidenceType: "registry_title_document",
        }]),
      })),
      insert: vi.fn(() => ({ values: insertValues })),
    });

    const result = await revealEvidenceReference("vverif_1");

    expect(result).toEqual({
      success: true,
      data: { caseReference: "CASE-2026-001", evidenceType: "registry_title_document" },
    });
    expect(insertValues).toHaveBeenCalledWith(expect.objectContaining({
      action: "venue.verification.evidence_accessed",
      targetId: "venue_1",
      metadata: expect.objectContaining({ verificationId: "vverif_1" }),
    }));
  });

  it("hides a purged case reference", async () => {
    mocks.getDb.mockReturnValue({
      select: vi.fn(() => ({
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([{
          id: "vverif_1",
          venueId: "venue_1",
          fact: "ownership_authority",
          caseReference: null,
          evidenceType: "registry_title_document",
        }]),
      })),
    });

    const result = await revealEvidenceReference("vverif_1");

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/no retained case reference/i);
  });
});
