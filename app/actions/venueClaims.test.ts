import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  requireAdmin: vi.fn(),
  headers: vi.fn(),
  getUserById: vi.fn(),
  checkRateLimit: vi.fn(),
  dbAtomic: vi.fn(),
  getDb: vi.fn(),
  promoteHostRole: vi.fn(),
  assertVerifiedAuthIdentity: vi.fn(),
  dispatchNotification: vi.fn(),
  generateId: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/db/client", () => ({ dbAtomic: mocks.dbAtomic, getDb: mocks.getDb }));
vi.mock("@/lib/auth", () => ({ requireAuth: mocks.requireAuth, requireAdmin: mocks.requireAdmin }));
vi.mock("@/db/repo/users", () => ({ getUserById: mocks.getUserById }));
vi.mock("@/lib/rateLimit", () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock("@/lib/hostRole", () => ({
  promoteHostRole: mocks.promoteHostRole,
  assertVerifiedAuthIdentity: mocks.assertVerifiedAuthIdentity,
}));
vi.mock("@/db/repo/notifications", () => ({ dispatchNotification: mocks.dispatchNotification }));
vi.mock("@/lib/id", () => ({ generateId: mocks.generateId }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/headers", () => ({ headers: mocks.headers }));

import { reviewVenueClaimRequest, submitVenueClaimRequest } from "./venueClaims";

const caller = {
  uid: "host-123", email: "host@example.test", emailVerified: true,
  isAdmin: false, isHost: false, name: "Host",
};
const profile = {
  id: "host-123", supabaseUid: "host-123", email: "host@example.test",
  emailVerified: true, name: "Host", deletedAt: null,
};
const venue = {
  id: "venue_legacy_123", status: "published", ownerUid: null, deletedAt: null,
};
// Shape returned by the Drizzle projection in reviewVenueClaimRequest.
const requestRow = {
  id: "claim_request_12345678",
  venueId: "venue_legacy_123",
  claimantUid: "host-123",
  type: "venue_claim_request",
  decision: "submitted",
  scores: { authorityRelationship: "owner", declarationAccepted: true },
};

function queryFor(rows: unknown[]) {
  const query = {
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    for: vi.fn().mockResolvedValue(rows),
  };
  return query;
}

function setupReviewQueries(rows: unknown[][]) {
  const queue = [...rows];
  const select = vi.fn(() => {
    const selected = queue.shift() ?? [];
    const query = {
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockImplementation(() => Promise.resolve(selected)),
      // Drizzle queries are thenable after WHERE; the audit lookup intentionally
      // has no LIMIT so duplicate rows remain observable to the fail-closed check.
      then: vi.fn((resolve: (value: unknown[]) => unknown) =>
        Promise.resolve(selected).then(resolve)
      ),
    };
    return query;
  });
  mocks.getDb.mockReturnValue({ select });
  return select;
}

function setupTransaction(rows: unknown[][]) {
  const queue = [...rows];
  const insertValues = vi.fn().mockResolvedValue(undefined);
  const updateWhere = vi.fn().mockResolvedValue([]);
  const updateSet = vi.fn().mockReturnValue({ where: updateWhere });
  const tx = {
    select: vi.fn(() => queryFor(queue.shift() ?? [])),
    insert: vi.fn(() => ({ values: insertValues })),
    update: vi.fn(() => ({ set: updateSet })),
  };
  mocks.dbAtomic.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback(tx));
  return { tx, insertValues, updateSet, updateWhere };
}

function requestForm(overrides: Record<string, string> = {}) {
  const form = new FormData();
  form.set("venueId", "venue_legacy_123");
  form.set("authorityRelationship", "owner");
  form.set("declarationAccepted", "on");
  for (const [key, value] of Object.entries(overrides)) form.set(key, value);
  return form;
}

function reviewForm(decision: "approved" | "rejected", overrides: Record<string, string> = {}) {
  const form = new FormData();
  form.set("requestId", requestRow.id);
  form.set("decision", decision);
  form.set("reason", "Reviewed the submitted property authority records and verified the claimant.");
  if (decision === "approved") {
    form.set("evidenceReference", "CASE-VERIFY-2026-001");
    form.set("evidenceType", "registry_title_document");
    form.set("evidenceReviewed", "on");
    form.set("conflictDeclared", "on");
  }
  for (const [key, value] of Object.entries(overrides)) form.set(key, value);
  return form;
}

describe("secure venue claim request workflow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuth.mockResolvedValue(caller);
    mocks.requireAdmin.mockResolvedValue({ ...caller, uid: "admin-1", email: "admin@citiviser.test", isAdmin: true });
    mocks.headers.mockResolvedValue(new Headers({
      "x-vercel-forwarded-for": "203.0.113.10",
      "user-agent": "Citiviser test",
    }));
    mocks.getUserById.mockResolvedValue(profile);
    mocks.checkRateLimit.mockResolvedValue({ allowed: true, remaining: 2, resetAt: Date.now() + 60_000, backendUnavailable: false });
    mocks.promoteHostRole.mockResolvedValue(undefined);
    mocks.assertVerifiedAuthIdentity.mockResolvedValue(undefined);
    mocks.dispatchNotification.mockResolvedValue(undefined);
    mocks.generateId.mockReturnValue("claim_request_12345678");
    mocks.revalidatePath.mockReturnValue(undefined);
  });

  it("stores a claim request event without changing venue ownership or payout fields", async () => {
    const { tx, insertValues, updateSet } = setupTransaction([
      [venue],   // locked venue
      [profile], // locked, canonical claimant profile
      [],        // active bookings
      [],        // active leads
      [],        // prior claim requests
    ]);

    const result = await submitVenueClaimRequest(requestForm());

    expect(result).toEqual({
      success: true,
      data: { venueId: "venue_legacy_123", requestId: "claim_request_12345678" },
    });
    expect(insertValues).toHaveBeenCalledWith(expect.objectContaining({
      id: "claim_request_12345678",
      type: "venue_claim_request",
      docId: "venue_legacy_123",
      authorUid: "host-123",
      decision: "submitted",
    }));
    expect(tx.update).not.toHaveBeenCalled();
    expect(updateSet).not.toHaveBeenCalled();
    expect(mocks.promoteHostRole).not.toHaveBeenCalled();
    expect(mocks.assertVerifiedAuthIdentity).toHaveBeenCalledWith("host-123", "host@example.test");
    expect(insertValues).toHaveBeenCalledWith(expect.objectContaining({
      action: "venue.claim.requested",
      targetType: "venue",
      targetId: "venue_legacy_123",
      ip: "203.0.113.10",
      userAgent: "Citiviser test",
      metadata: expect.objectContaining({
        requestId: "claim_request_12345678",
        ownershipTransferred: false,
      }),
    }));
  });

  it("rejects representative or property-manager requests from the owner-transfer workflow", async () => {
    const result = await submitVenueClaimRequest(requestForm({ authorityRelationship: "property_manager" }));

    expect(result.success).toBe(false);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("returns success when cache revalidation fails after the claim request commits", async () => {
    mocks.revalidatePath.mockImplementation(() => {
      throw new Error("cache invalidation unavailable");
    });
    setupTransaction([
      [venue],
      [profile],
      [],
      [],
      [],
    ]);

    const result = await submitVenueClaimRequest(requestForm());

    expect(result.success).toBe(true);
    expect(mocks.dbAtomic).toHaveBeenCalledTimes(1);
  });

  it("requires an explicit authority declaration before a claim request", async () => {
    const form = requestForm();
    form.delete("declarationAccepted");

    const result = await submitVenueClaimRequest(form);

    expect(result.success).toBe(false);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("allows verified Auth when the canonical profile detaches a colliding legacy email", async () => {
    mocks.getUserById.mockResolvedValue({ ...profile, email: null, emailVerified: false });
    setupTransaction([
      [venue],
      [{ id: "host-123", supabaseUid: "host-123", deletedAt: null }],
      [],
      [],
      [],
    ]);

    const result = await submitVenueClaimRequest(requestForm());

    expect(result.success).toBe(true);
    expect(mocks.assertVerifiedAuthIdentity).toHaveBeenCalledWith("host-123", "host@example.test");
  });

  it("fails closed when the Auth email is verified but the profile UID crosswalk is noncanonical", async () => {
    mocks.getUserById.mockResolvedValue({ ...profile, supabaseUid: "legacy-firebase-uid" });

    const result = await submitVenueClaimRequest(requestForm());

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/canonical account profile/i);
    expect(mocks.assertVerifiedAuthIdentity).toHaveBeenCalledWith("host-123", "host@example.test");
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("fails closed when current Supabase Auth email verification is unavailable", async () => {
    mocks.assertVerifiedAuthIdentity.mockRejectedValueOnce(new Error("not confirmed"));

    const result = await submitVenueClaimRequest(requestForm());

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/current Supabase Auth email/i);
    expect(mocks.getUserById).not.toHaveBeenCalled();
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("requires the authenticated email to be verified", async () => {
    mocks.requireAuth.mockResolvedValue({ ...caller, emailVerified: false });

    const result = await submitVenueClaimRequest(requestForm());

    expect(result.success).toBe(false);
    expect(mocks.getUserById).not.toHaveBeenCalled();
    expect(mocks.assertVerifiedAuthIdentity).not.toHaveBeenCalled();
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("blocks claim requests when an active reservation exists", async () => {
    const { tx, insertValues } = setupTransaction([
      [venue],
      [profile],
      [{ id: "booking_active_1" }],
    ]);

    const result = await submitVenueClaimRequest(requestForm());

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/active reservation/i);
    expect(tx.insert).not.toHaveBeenCalled();
    expect(insertValues).not.toHaveBeenCalled();
  });

  it("blocks duplicate requests while a prior request has no review event", async () => {
    const { tx, insertValues } = setupTransaction([
      [venue],
      [profile],
      [],
      [],
      [{ id: "claim_previous_12345678" }],
      [], // no review event for the prior request
    ]);

    const result = await submitVenueClaimRequest(requestForm());

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/already under review/i);
    expect(tx.insert).not.toHaveBeenCalled();
    expect(insertValues).not.toHaveBeenCalled();
  });

  it("applies both account and IP budgets before creating a claim request", async () => {
    mocks.checkRateLimit
      .mockResolvedValueOnce({ allowed: true, remaining: 2, resetAt: Date.now() + 60_000, backendUnavailable: false })
      .mockResolvedValueOnce({ allowed: false, remaining: 0, resetAt: Date.now() + 60_000, backendUnavailable: false });

    const result = await submitVenueClaimRequest(requestForm());

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/claim-request limit/i);
    expect(mocks.checkRateLimit).toHaveBeenNthCalledWith(1, expect.objectContaining({
      key: "venue:claim-request:user:host-123",
      max: 3,
      failClosed: true,
    }));
    expect(mocks.checkRateLimit).toHaveBeenNthCalledWith(2, expect.objectContaining({
      key: "venue:claim-request:ip:203.0.113.10",
      max: 12,
      failClosed: true,
    }));
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("fails closed when the distributed request limiter is unavailable", async () => {
    mocks.checkRateLimit.mockResolvedValue({
      allowed: false, remaining: 0, resetAt: Date.now() + 60_000, backendUnavailable: true,
    });

    const result = await submitVenueClaimRequest(requestForm());

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/temporarily unavailable/i);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("requires an evidence reference before an administrator can approve", async () => {
    const result = await reviewVenueClaimRequest(reviewForm("approved", { evidenceReference: "" }));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/evidence/i);
    expect(mocks.getDb).not.toHaveBeenCalled();
    expect(mocks.promoteHostRole).not.toHaveBeenCalled();
  });

  it("rejects evidence references containing control characters or unsafe separators", async () => {
    const form = reviewForm("approved", { evidenceReference: "CASE-VERIFY-2026-001\\nforged" });

    const result = await reviewVenueClaimRequest(form);

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/6–160 character evidence\/case reference/i);
    expect(mocks.getDb).not.toHaveBeenCalled();
    expect(mocks.promoteHostRole).not.toHaveBeenCalled();
  });

  it("rejects approval without an explicit evidence-review attestation", async () => {
    const form = reviewForm("approved");
    form.delete("evidenceReviewed");

    const result = await reviewVenueClaimRequest(form);

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/evidence must be reviewed/i);
    expect(mocks.getDb).not.toHaveBeenCalled();
    expect(mocks.promoteHostRole).not.toHaveBeenCalled();
  });

  it("blocks approval when the immutable request-email audit record is missing", async () => {
    setupReviewQueries([[requestRow], []]);
    const { tx, insertValues, updateSet } = setupTransaction([]);

    const result = await reviewVenueClaimRequest(reviewForm("approved"));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/audit record is missing or ambiguous/i);
    expect(mocks.assertVerifiedAuthIdentity).not.toHaveBeenCalled();
    expect(mocks.promoteHostRole).not.toHaveBeenCalled();
    expect(tx.update).not.toHaveBeenCalled();
    expect(updateSet).not.toHaveBeenCalled();
    expect(insertValues).not.toHaveBeenCalled();
  });

  it("fails closed when the claim audit snapshot is duplicated", async () => {
    setupReviewQueries([
      [requestRow],
      [
        { actorEmail: "host@example.test" },
        { actorEmail: "different@example.test" },
      ],
    ]);
    const { tx, insertValues, updateSet } = setupTransaction([]);

    const result = await reviewVenueClaimRequest(reviewForm("approved"));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/audit record is missing or ambiguous/i);
    expect(mocks.assertVerifiedAuthIdentity).not.toHaveBeenCalled();
    expect(mocks.promoteHostRole).not.toHaveBeenCalled();
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
    expect(tx.update).not.toHaveBeenCalled();
    expect(updateSet).not.toHaveBeenCalled();
    expect(insertValues).not.toHaveBeenCalled();
  });

  it("blocks approval if the live Auth email no longer matches the audited request email", async () => {
    setupReviewQueries([[requestRow], [{ actorEmail: "host@example.test" }]]);
    mocks.assertVerifiedAuthIdentity.mockRejectedValueOnce(new Error("verified account changed"));
    const { tx, insertValues, updateSet } = setupTransaction([]);

    const result = await reviewVenueClaimRequest(reviewForm("approved"));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/current verified account/i);
    expect(mocks.promoteHostRole).not.toHaveBeenCalled();
    expect(tx.update).not.toHaveBeenCalled();
    expect(updateSet).not.toHaveBeenCalled();
    expect(insertValues).not.toHaveBeenCalled();
  });

  it("blocks owner-level approval for a request submitted by a representative", async () => {
    const representativeRequest = {
      ...requestRow,
      scores: { authorityRelationship: "property_manager" },
    };
    mocks.getDb.mockReturnValue({
      select: vi.fn(() => ({
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([representativeRequest]),
      })),
    });

    const result = await reviewVenueClaimRequest(reviewForm("approved"));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/only a legal property owner/i);
    expect(mocks.promoteHostRole).not.toHaveBeenCalled();
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("transfers ownership using the audited Auth email when the profile email is detached", async () => {
    setupReviewQueries([[requestRow], [{ actorEmail: "host@example.test" }]]);
    mocks.getUserById.mockResolvedValue({ ...profile, email: null, emailVerified: false });
    const { insertValues, updateSet } = setupTransaction([
      [venue],       // lock venue first
      [requestRow],  // lock claim request
      [],            // no prior review
      [{ ...profile, email: null, emailVerified: false }], // re-lock the canonical claimant profile
      [],            // no active bookings
      [],            // no active leads
    ]);

    const result = await reviewVenueClaimRequest(reviewForm("approved"));

    expect(result).toEqual({ success: true, data: { venueId: "venue_legacy_123" } });
    expect(mocks.assertVerifiedAuthIdentity).toHaveBeenCalledWith("host-123", "host@example.test");
    expect(mocks.promoteHostRole).toHaveBeenCalledWith("host-123", false, "host@example.test");
    expect(updateSet).toHaveBeenCalledWith(expect.objectContaining({
      ownerUid: "host-123",
      ownerEmail: "host@example.test",
      ownerPhone: null,
      hostUpiId: null,
      status: "pending",
      verified: false,
    }));
    expect(insertValues).toHaveBeenCalledWith(expect.objectContaining({
      type: "venue_claim_review",
      docId: requestRow.id,
      authorUid: "admin-1",
      decision: "approved",
      scores: expect.objectContaining({
        evidenceReference: "CASE-VERIFY-2026-001",
        evidenceReviewed: true,
      }),
    }));
    expect(updateSet).toHaveBeenCalledWith(expect.objectContaining({
      status: "revoked",
    }));
    expect(insertValues).toHaveBeenCalledWith(expect.objectContaining({
      venueId: "venue_legacy_123",
      fact: "ownership_authority",
      status: "approved",
      evidenceType: "registry_title_document",
      recheckAt: expect.any(Date),
      reviewerUid: "admin-1",
    }));
    expect(insertValues).toHaveBeenCalledWith(expect.objectContaining({
      action: "venue.claim.approved",
      targetType: "venue",
      targetId: "venue_legacy_123",
      metadata: expect.objectContaining({
        requestId: requestRow.id,
        evidenceReference: "CASE-VERIFY-2026-001",
        evidenceType: "registry_title_document",
        evidenceReviewed: true,
        ownershipTransferred: true,
        publicationStatus: "pending",
        legacyContactCleared: true,
        dualReview: false,
      }),
    }));
  });

  it("refuses an ownership approval without an evidence type", async () => {
    const result = await reviewVenueClaimRequest(reviewForm("approved", { evidenceType: "" }));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/evidence type/i);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("refuses an ownership approval without a conflict-of-interest declaration", async () => {
    const form = reviewForm("approved");
    form.delete("conflictDeclared");

    const result = await reviewVenueClaimRequest(form);

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/conflict/i);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("refuses self-approval by the claimant administrator", async () => {
    const selfRequest = { ...requestRow, claimantUid: "host-123" };
    mocks.requireAdmin.mockResolvedValue({ ...caller, isAdmin: true });
    mocks.getUserById.mockResolvedValue({ ...profile, id: "host-123" });
    mocks.getDb.mockReturnValue({
      select: vi.fn(() => ({
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([selfRequest]),
      })),
    });

    const result = await reviewVenueClaimRequest(reviewForm("approved"));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/cannot approve their own/i);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("requires a second administrator when legacy host contact is present", async () => {
    mocks.getDb.mockReturnValue({
      select: vi.fn(() => ({
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([requestRow]),
      })),
    });
    setupReviewQueries([[requestRow], [{ actorEmail: "host@example.test" }]]);
    setupTransaction([
      [{
        id: "venue_legacy_123", status: "published", ownerUid: null,
        ownerEmail: "legacy@example.test", ownerPhone: "9876543210",
        hostUpiId: "legacy@ybl", deletedAt: null,
      }],
    ]);

    const result = await reviewVenueClaimRequest(reviewForm("approved"));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/second administrator/i);
  });

  it("refuses a second reviewer who is the same administrator", async () => {
    mocks.getDb.mockReturnValue({
      select: vi.fn(() => ({
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([requestRow]),
      })),
    });
    setupReviewQueries([[requestRow], [{ actorEmail: "host@example.test" }]]);
    setupTransaction([
      [{
        id: "venue_legacy_123", status: "published", ownerUid: null,
        ownerEmail: "legacy@example.test", ownerPhone: null,
        hostUpiId: null, deletedAt: null,
      }],
    ]);

    const result = await reviewVenueClaimRequest(reviewForm("approved", { secondReviewerUid: "admin-1" }));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/different administrator/i);
  });

  it("does not report an approved transaction as failed when cache revalidation throws", async () => {
    mocks.getDb.mockReturnValue({
      select: vi.fn(() => ({
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([requestRow]),
      })),
    });
    mocks.revalidatePath.mockImplementation(() => {
      throw new Error("cache invalidation unavailable");
    });
    setupTransaction([
      [venue],
      [requestRow],
      [],
    ]);

    const result = await reviewVenueClaimRequest(reviewForm("rejected"));

    expect(result).toEqual({ success: true, data: { venueId: "venue_legacy_123" } });
  });

  it("records a rejection without granting host role or changing the venue", async () => {
    mocks.getDb.mockReturnValue({
      select: vi.fn(() => ({
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([requestRow]),
      })),
    });
    const { tx, insertValues, updateSet } = setupTransaction([
      [venue],      // lock venue first
      [requestRow], // lock claim request
      [],           // no prior review
    ]);

    const result = await reviewVenueClaimRequest(reviewForm("rejected"));

    expect(result.success).toBe(true);
    expect(mocks.promoteHostRole).not.toHaveBeenCalled();
    expect(tx.update).not.toHaveBeenCalled();
    expect(updateSet).not.toHaveBeenCalled();
    expect(insertValues).toHaveBeenCalledWith(expect.objectContaining({
      type: "venue_claim_review",
      decision: "rejected",
    }));
  });
});
