import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  requireAdmin: vi.fn(),
  requireHostOrAdmin: vi.fn(),
  getUserById: vi.fn(),
  getUserByEmail: vi.fn(),
  checkRateLimit: vi.fn(),
  getDb: vi.fn(),
  dbAtomic: vi.fn(),
  repoCreateVenue: vi.fn(),
  dispatchNotification: vi.fn(),
  enhanceVenueListing: vi.fn(),
  isAllowedImageUrl: vi.fn(),
  pingWebSubHub: vi.fn(),
  audit: vi.fn(),
  revalidatePath: vi.fn(),
  getSupabaseServer: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requireAuth: mocks.requireAuth,
  requireAdmin: mocks.requireAdmin,
  requireHostOrAdmin: mocks.requireHostOrAdmin,
}));
vi.mock("@/db/repo/users", () => ({
  getUserById: mocks.getUserById,
  getUserByEmail: mocks.getUserByEmail,
}));
vi.mock("@/db/repo/rateLimit", () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock("@/db/client", () => ({
  getDb: mocks.getDb,
  dbAtomic: mocks.dbAtomic,
}));
vi.mock("@/db/repo/venues", () => ({ createVenue: mocks.repoCreateVenue }));
vi.mock("@/db/repo/notifications", () => ({ dispatchNotification: mocks.dispatchNotification }));
vi.mock("@/lib/groq", () => ({ enhanceVenueListing: mocks.enhanceVenueListing }));
vi.mock("@/lib/cover", () => ({ isAllowedImageUrl: mocks.isAllowedImageUrl }));
vi.mock("@/lib/rankEngine", () => ({ pingWebSubHub: mocks.pingWebSubHub }));
vi.mock("@/lib/audit", () => ({ audit: mocks.audit }));
vi.mock("@/lib/supabase/server", () => ({ getSupabaseServer: mocks.getSupabaseServer }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import {
  claimVenue,
  createVenue,
  createVenueAuthorityUpload,
  deleteVenueAsAdmin,
  reviewVenueAuthorityEvidenceAsAdmin,
  revokeVenueVerificationAsAdmin,
  updateVenuePriceAsAdmin,
  updateVenueStatus,
} from "./venue";

const actor = {
  uid: "host-123",
  email: "host@example.test",
  emailVerified: true,
  name: "Host",
  isHost: false,
  isAdmin: false,
};

function createForm() {
  const data = new FormData();
  data.set("propertyName", "Garden Banquet");
  data.set("description", "A spacious event venue with indoor hall and outdoor lawn.");
  data.set("category", "Banquet Hall");
  data.set("listingType", "Venue");
  data.set("location", "Sector 62, Noida, Uttar Pradesh");
  data.set("city", "Noida");
  data.set("state", "Uttar Pradesh");
  data.set("pincode", "201309");
  data.set("price", "80000");
  data.set("priceUnit", "per_event");
  data.set("advancePercentage", "20");
  data.set("minGuestCapacity", "50");
  data.set("maxGuestCapacity", "300");
  data.append("amenities", "Parking");
  data.append("amenities", "Catering");
  data.set("ownerUid", actor.uid);
  data.set("ownerEmail", actor.email);
  data.set("ownerName", "Host Name");
  data.set("ownerPhone", "9876543210");
  data.set("upiId", "host@upi");
  data.set("coverImage", "https://res.cloudinary.com/demo/image/upload/v1/garden.jpg");
  return data;
}

function claimForm() {
  const data = new FormData();
  data.set("venueId", "venue_unclaimed_123");
  data.set("propertyName", "Garden Banquet");
  data.set("description", "A spacious event venue with indoor hall and outdoor lawn.");
  data.set("location", "Sector 62, Noida, Uttar Pradesh");
  data.set("city", "Noida");
  data.set("state", "Uttar Pradesh");
  data.set("pincode", "201309");
  data.set("price", "80000");
  data.set("priceUnit", "per_event");
  data.set("capacity", "300");
  data.set("ownerPhone", "9876543210");
  data.set("upiId", "host@upi");
  data.set("listingType", "Venue");
  data.set("coverImage", "https://res.cloudinary.com/demo/image/upload/v1/garden.jpg");
  return data;
}

function setupHostRoleSync(options: { userMissing?: boolean; updateError?: boolean } = {}) {
  const updateUserById = vi.fn().mockResolvedValue({
    error: options.updateError ? { message: "Auth metadata update failed" } : null,
  });
  const authGetUserById = vi.fn().mockResolvedValue({
    data: options.userMissing ? { user: null } : {
      user: { id: actor.uid, app_metadata: { role: "customer", safeFlag: "preserve" } },
    },
    error: null,
  });
  mocks.getSupabaseServer.mockReturnValue({
    auth: {
      admin: {
        getUserById: authGetUserById,
        updateUserById,
      },
    },
  });
  const updateReturning = vi.fn().mockResolvedValue([{ id: actor.uid }]);
  const updateWhere = vi.fn().mockReturnValue({ returning: updateReturning });
  const updateSet = vi.fn().mockReturnValue({ where: updateWhere });
  mocks.getDb.mockReturnValue({
    update: vi.fn(() => ({ set: updateSet })),
  });
  return { authGetUserById, updateUserById, updateSet, updateReturning };
}

function setupAuthorityReviewTransaction(options: {
  evidence?: Record<string, unknown> | null;
  venue?: Record<string, unknown> | null;
} = {}) {
  const evidenceRows = options.evidence === null ? [] : [options.evidence ?? {
    id: "evidence-123",
    venueId: "venue_pending_123",
    ownerUid: "host-123",
    createdBy: "uploader-123",
    method: "official_website",
    status: "pending_review",
    sha256: "a".repeat(64),
    fileSize: 128,
  }];
  const venueRows = options.venue === null ? [] : [options.venue ?? {
    id: "venue_pending_123",
    ownerUid: "host-123",
    status: "pending",
    verified: false,
    deletedAt: null,
  }];
  let selectIndex = 0;
  const select = vi.fn(() => {
    const rows = selectIndex++ === 0 ? evidenceRows : venueRows;
    const forUpdate = vi.fn().mockResolvedValue(rows);
    const limit = vi.fn().mockReturnValue({ for: forUpdate });
    return {
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      limit,
    };
  });
  const updateReturning = vi.fn().mockResolvedValue([{ id: "evidence-123" }]);
  const updateWhere = vi.fn().mockReturnValue({ returning: updateReturning });
  const updateSet = vi.fn().mockReturnValue({ where: updateWhere });
  const insertValues = vi.fn().mockResolvedValue([]);
  const tx = {
    select,
    update: vi.fn(() => ({ set: updateSet })),
    insert: vi.fn(() => ({ values: insertValues })),
  };
  mocks.dbAtomic.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback(tx));
  return { tx, select, updateSet, updateReturning, insertValues };
}

function setupModerationTransaction(options: {
  venue?: Record<string, unknown> | null;
  activeBookings?: Array<{ id: string }>;
  updateRows?: Array<{ id: string }>;
  auditFailure?: boolean;
} = {}) {
  const venueRows = options.venue === null ? [] : [options.venue ?? {
    id: "venue_pending_123",
    status: "pending",
    ownerUid: "host-123",
    deletedAt: null,
    price: "80000.00",
    coverImage: "https://res.cloudinary.com/demo/image/upload/v1/garden.jpg",
    images: [],
    verified: true,
  }];
  let selectCount = 0;
  const select = vi.fn(() => {
    const rows = selectCount++ === 0 ? venueRows : (options.activeBookings ?? []);
    const limit = vi.fn().mockImplementation(() => ({
      // The first query uses FOR UPDATE; ordinary active-booking queries are
      // awaited directly. The thenable keeps both Drizzle call shapes faithful.
      then: (resolve: (value: unknown[]) => unknown, reject?: (reason: unknown) => unknown) =>
        Promise.resolve(rows).then(resolve, reject),
      for: vi.fn().mockResolvedValue(rows),
    }));
    return {
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      limit,
    };
  });
  const updateReturning = vi.fn().mockResolvedValue(options.updateRows ?? [{ id: "venue_pending_123" }]);
  const updateWhere = vi.fn().mockReturnValue({ returning: updateReturning });
  const updateSet = vi.fn().mockReturnValue({ where: updateWhere });
  const insertValues = vi.fn().mockImplementation(() => {
    if (options.auditFailure) throw new Error("audit insert failed");
    return Promise.resolve([]);
  });
  const tx = {
    select,
    update: vi.fn(() => ({ set: updateSet })),
    insert: vi.fn(() => ({ values: insertValues })),
  };
  mocks.dbAtomic.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback(tx));
  return { tx, select, updateSet, updateReturning, insertValues };
}

describe("private host authority evidence upload authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireHostOrAdmin.mockResolvedValue({
      uid: "host-123",
      email: "host@example.test",
      isAdmin: false,
      isHost: true,
    });
    mocks.checkRateLimit.mockResolvedValue({ allowed: true, backendUnavailable: false });
  });

  it("rejects a host attempting to upload evidence for another host's venue", async () => {
    const venueRows = [{
      id: "venue-owned-by-another-host",
      ownerUid: "different-host",
      status: "pending",
      verified: false,
      deletedAt: null,
    }];
    const limit = vi.fn().mockReturnValue({
      for: vi.fn().mockResolvedValue(venueRows),
    });
    const selectChain = {
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      limit,
    };
    const tx = {
      select: vi.fn(() => selectChain),
      insert: vi.fn(),
    };
    mocks.dbAtomic.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback(tx));

    const form = new FormData();
    form.set("venueId", "venue-owned-by-another-host");
    form.set("method", "official_website");
    form.set("contentType", "application/pdf");
    form.set("expectedSize", "1024");

    const result = await createVenueAuthorityUpload(form);

    expect(result).toMatchObject({ success: false });
    expect((result as { error: string }).error).toContain("claimed venue owner");
    expect(tx.insert).not.toHaveBeenCalled();
    expect(mocks.getSupabaseServer).not.toHaveBeenCalled();
  });

  it("requires host or administrator authentication before issuing an upload token", async () => {
    mocks.requireHostOrAdmin.mockRejectedValue(new Error("forbidden"));

    const form = new FormData();
    form.set("venueId", "venue-owned-by-another-host");
    form.set("method", "official_website");
    form.set("contentType", "application/pdf");
    form.set("expectedSize", "1024");

    const result = await createVenueAuthorityUpload(form);

    expect(result).toMatchObject({ success: false, error: "Host or administrator access required." });
    expect(mocks.checkRateLimit).not.toHaveBeenCalled();
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });
});

describe("updateVenueStatus moderation state machine", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkRateLimit.mockResolvedValue({ allowed: true, backendUnavailable: false });
    mocks.requireAdmin.mockResolvedValue({
      uid: "admin-123",
      email: "admin@example.test",
      isAdmin: true,
      isHost: true,
    });
    mocks.requireHostOrAdmin.mockResolvedValue({
      uid: "host-123",
      email: "host@example.test",
      isAdmin: false,
      isHost: true,
    });
    mocks.checkRateLimit.mockResolvedValue({ allowed: true, backendUnavailable: false });
  });

  it("publishes only a claimed, complete pending listing and writes audit in the transaction", async () => {
    const { tx, updateSet, insertValues } = setupModerationTransaction();

    const result = await updateVenueStatus("venue_pending_123", "published");

    expect(result).toEqual({ success: true });
    expect(updateSet).toHaveBeenCalledWith(expect.objectContaining({ status: "published" }));
    expect(insertValues).toHaveBeenCalledWith(expect.objectContaining({
      actorUid: "admin-123",
      action: "venue.moderation_status",
      targetType: "venue",
      targetId: "venue_pending_123",
      metadata: expect.objectContaining({ fromStatus: "pending", toStatus: "published" }),
    }));
    expect(tx.update).toHaveBeenCalledTimes(1);
    expect(tx.insert).toHaveBeenCalledTimes(1);
  });

  it("refuses to publish an ownerless legacy venue", async () => {
    const { tx } = setupModerationTransaction({
      venue: {
        id: "venue_pending_123",
        status: "pending",
        ownerUid: null,
        deletedAt: null,
        price: "80000.00",
        coverImage: "https://res.cloudinary.com/demo/image/upload/v1/garden.jpg",
        images: [],
      },
    });

    const result = await updateVenueStatus("venue_pending_123", "published");

    expect(result).toMatchObject({ success: false });
    expect((result as { error: string }).error).toContain("claimed by an approved host");
    expect(tx.update).not.toHaveBeenCalled();
    expect(tx.insert).not.toHaveBeenCalled();
  });

  it("refuses to publish an incomplete listing without a price or photo", async () => {
    const { tx } = setupModerationTransaction({
      venue: {
        id: "venue_pending_123",
        status: "pending",
        ownerUid: "host-123",
        deletedAt: null,
        price: "0.00",
        coverImage: null,
        images: [],
      },
    });

    const result = await updateVenueStatus("venue_pending_123", "published");

    expect(result).toMatchObject({ success: false });
    expect(tx.update).not.toHaveBeenCalled();
    expect(tx.insert).not.toHaveBeenCalled();
  });

  it("refuses to hide a published venue while an active booking exists", async () => {
    const { tx } = setupModerationTransaction({
      venue: {
        id: "venue_pending_123",
        status: "published",
        ownerUid: "host-123",
        deletedAt: null,
        price: "80000.00",
        coverImage: "https://res.cloudinary.com/demo/image/upload/v1/garden.jpg",
        images: [],
      },
      activeBookings: [{ id: "booking_active_123" }],
    });

    const result = await updateVenueStatus("venue_pending_123", "inactive");

    expect(result).toMatchObject({ success: false });
    expect((result as { error: string }).error).toContain("Resolve active bookings");
    expect(tx.update).not.toHaveBeenCalled();
    expect(tx.insert).not.toHaveBeenCalled();
  });

  it("requires rejected listings to return to pending review before republishing", async () => {
    const { tx } = setupModerationTransaction({
      venue: {
        id: "venue_pending_123",
        status: "rejected",
        ownerUid: "host-123",
        deletedAt: null,
        price: "80000.00",
        coverImage: "https://res.cloudinary.com/demo/image/upload/v1/garden.jpg",
        images: [],
      },
    });

    const result = await updateVenueStatus("venue_pending_123", "published");

    expect(result).toMatchObject({ success: false });
    expect((result as { error: string }).error).toContain("Return it to pending review first");
    expect(tx.update).not.toHaveBeenCalled();
  });

  it("returns a failure for missing venues without creating audit records", async () => {
    const { tx } = setupModerationTransaction({ venue: null });

    const result = await updateVenueStatus("venue_missing_123", "published");

    expect(result).toMatchObject({ success: false, error: "Venue not found." });
    expect(tx.update).not.toHaveBeenCalled();
    expect(tx.insert).not.toHaveBeenCalled();
  });

  it("does not create another audit event for an idempotent status request", async () => {
    const { tx } = setupModerationTransaction({
      venue: {
        id: "venue_pending_123",
        status: "published",
        ownerUid: "host-123",
        verified: true,
        deletedAt: null,
        price: "80000.00",
        coverImage: "https://res.cloudinary.com/demo/image/upload/v1/garden.jpg",
        images: [],
      },
    });

    const result = await updateVenueStatus("venue_pending_123", "published");

    expect(result).toEqual({ success: true });
    expect(tx.update).not.toHaveBeenCalled();
    expect(tx.insert).not.toHaveBeenCalled();
  });

  it("fails the moderation action if the audit insert fails", async () => {
    const { tx } = setupModerationTransaction({ auditFailure: true });

    const result = await updateVenueStatus("venue_pending_123", "published");

    expect(result).toMatchObject({
      success: false,
      error: "Venue moderation could not be completed. No status change was committed.",
    });
    expect(tx.update).toHaveBeenCalledTimes(1);
    expect(tx.insert).toHaveBeenCalledTimes(1);
  });

  it("refuses to publish a claimed listing until an administrator records host-authority review", async () => {
    const { tx } = setupModerationTransaction({
      venue: {
        id: "venue_pending_123",
        status: "pending",
        ownerUid: "host-123",
        verified: false,
        deletedAt: null,
        price: "80000.00",
        coverImage: "https://res.cloudinary.com/demo/image/upload/v1/garden.jpg",
        images: [],
      },
    });

    const result = await updateVenueStatus("venue_pending_123", "published");

    expect(result).toMatchObject({ success: false });
    expect((result as { error: string }).error).toContain("host-authority review");
    expect(tx.update).not.toHaveBeenCalled();
    expect(tx.insert).not.toHaveBeenCalled();
  });

  it("requires an explicit administrator decision before a venue becomes verified", async () => {
    const { updateSet, insertValues } = setupAuthorityReviewTransaction();
    const form = new FormData();
    form.set("evidenceId", "evidence-123");
    form.set("decision", "approve");

    const result = await reviewVenueAuthorityEvidenceAsAdmin(form);

    expect(result).toEqual({ success: true });
    expect(updateSet).toHaveBeenNthCalledWith(1, expect.objectContaining({
      status: "approved",
      reviewedBy: "admin-123",
      reviewedAt: expect.any(Date),
    }));
    expect(updateSet).toHaveBeenNthCalledWith(2, expect.objectContaining({
      verified: true,
    }));
    expect(insertValues).toHaveBeenCalledWith(expect.objectContaining({
      actorUid: "admin-123",
      action: "venue.host_authority_evidence_approved",
      metadata: expect.objectContaining({
        evidenceId: "evidence-123",
        decision: "approved",
        policyVersion: "host-authority-review-v2",
      }),
    }));
  });

  it("rejects authority evidence without marking the venue verified", async () => {
    const { updateSet, insertValues } = setupAuthorityReviewTransaction();
    const form = new FormData();
    form.set("evidenceId", "evidence-123");
    form.set("decision", "reject");

    const result = await reviewVenueAuthorityEvidenceAsAdmin(form);

    expect(result).toEqual({ success: true });
    expect(updateSet).toHaveBeenCalledTimes(1);
    expect(updateSet).toHaveBeenCalledWith(expect.objectContaining({
      status: "rejected",
      reviewedBy: "admin-123",
    }));
    expect(insertValues).toHaveBeenCalledWith(expect.objectContaining({
      action: "venue.host_authority_evidence_rejected",
    }));
  });

  it("rejects an administrator attempting to review their own uploaded evidence", async () => {
    const { tx, updateSet } = setupAuthorityReviewTransaction({
      evidence: {
        id: "evidence-123",
        venueId: "venue_pending_123",
        ownerUid: "host-123",
        createdBy: "admin-123",
        method: "official_website",
        status: "pending_review",
        sha256: "a".repeat(64),
        fileSize: 128,
      },
    });
    const form = new FormData();
    form.set("evidenceId", "evidence-123");
    form.set("decision", "approve");

    const result = await reviewVenueAuthorityEvidenceAsAdmin(form);

    expect(result).toMatchObject({ success: false });
    expect((result as { error: string }).error).toContain("different administrator");
    expect(tx.update).not.toHaveBeenCalled();
    expect(tx.insert).not.toHaveBeenCalled();
    expect(updateSet).not.toHaveBeenCalled();
  });

  it("does not approve evidence if the claimed owner changed", async () => {
    const { tx, updateSet } = setupAuthorityReviewTransaction({
      venue: {
        id: "venue_pending_123",
        ownerUid: "different-host",
        status: "pending",
        verified: false,
        deletedAt: null,
      },
    });
    const form = new FormData();
    form.set("evidenceId", "evidence-123");
    form.set("decision", "approve");

    const result = await reviewVenueAuthorityEvidenceAsAdmin(form);

    expect(result).toMatchObject({ success: false });
    expect((result as { error: string }).error).toContain("identity changed");
    expect(tx.update).not.toHaveBeenCalled();
    expect(tx.insert).not.toHaveBeenCalled();
    expect(updateSet).not.toHaveBeenCalled();
  });

  it("revokes authority review and delists a currently published venue atomically", async () => {
    const { updateSet, insertValues } = setupModerationTransaction({
      venue: {
        id: "venue_pending_123",
        status: "published",
        ownerUid: "host-123",
        verified: true,
        deletedAt: null,
      },
    });
    const form = new FormData();
    form.set("venueId", "venue_pending_123");
    form.set("reason", "evidence_expired");

    const result = await revokeVenueVerificationAsAdmin(form);

    expect(result).toEqual({ success: true });
    expect(updateSet).toHaveBeenCalledWith(expect.objectContaining({
      verified: false,
      status: "inactive",
    }));
    expect(insertValues).toHaveBeenCalledWith(expect.objectContaining({
      action: "venue.host_authority_review_revoked",
      metadata: expect.objectContaining({
        reason: "evidence_expired",
        previousStatus: "published",
        nextStatus: "inactive",
      }),
    }));
  });

});

describe("admin venue maintenance actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({
      uid: "admin-123",
      email: "admin@example.test",
      isAdmin: true,
      isHost: true,
    });
  });

  it("validates admin price edits before opening a transaction", async () => {
    const result = await updateVenuePriceAsAdmin("venue_123", "-100");

    expect(result).toMatchObject({ success: false });
    expect((result as { error: string }).error).toContain("at least ₹500");
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("updates price and writes audit evidence inside the transaction", async () => {
    const { updateSet, insertValues } = setupModerationTransaction();

    const result = await updateVenuePriceAsAdmin("venue_pending_123", "120000");

    expect(result).toEqual({ success: true });
    expect(updateSet).toHaveBeenCalledWith(expect.objectContaining({
      price: "120000.00",
    }));
    expect(insertValues).toHaveBeenCalledWith(expect.objectContaining({
      actorUid: "admin-123",
      action: "venue.price_updated",
      targetType: "venue",
      targetId: "venue_pending_123",
      metadata: expect.objectContaining({ toPrice: "120000.00" }),
    }));
  });

  it("does not soft-delete a venue while active bookings exist", async () => {
    const { tx } = setupModerationTransaction({
      activeBookings: [{ id: "booking_active_123" }],
    });

    const result = await deleteVenueAsAdmin("venue_pending_123");

    expect(result).toMatchObject({ success: false });
    expect((result as { error: string }).error).toContain("Resolve active bookings");
    expect(tx.update).not.toHaveBeenCalled();
    expect(tx.insert).not.toHaveBeenCalled();
  });

  it("soft-deletes a venue and audits the status change atomically", async () => {
    const { updateSet, insertValues } = setupModerationTransaction();

    const result = await deleteVenueAsAdmin("venue_pending_123");

    expect(result).toEqual({ success: true });
    expect(updateSet).toHaveBeenCalledWith(expect.objectContaining({
      status: "deleted",
      deletedAt: expect.any(Date),
      updatedAt: expect.any(Date),
    }));
    expect(insertValues).toHaveBeenCalledWith(expect.objectContaining({
      actorUid: "admin-123",
      action: "venue.soft_deleted",
      targetId: "venue_pending_123",
      metadata: expect.objectContaining({ toStatus: "deleted" }),
    }));
  });

  it("does not report successful deletion if the audit write fails", async () => {
    setupModerationTransaction({ auditFailure: true });

    const result = await deleteVenueAsAdmin("venue_pending_123");

    expect(result).toMatchObject({
      success: false,
      error: "The venue could not be deleted. No deletion was committed.",
    });
  });
});

describe("venue onboarding role synchronization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.stubEnv("ADMIN_EMAIL", "");
    mocks.requireAuth.mockResolvedValue(actor);
    mocks.getUserById.mockResolvedValue({
      id: actor.uid,
      email: actor.email,
      deletedAt: null,
    });
    mocks.checkRateLimit.mockResolvedValue({ allowed: true, resetAt: Date.now() + 60_000 });
    mocks.isAllowedImageUrl.mockReturnValue(true);
    mocks.enhanceVenueListing.mockResolvedValue({
      approved: false,
      reason: "Editorial enhancement only; moderation is still required.",
      aiDescription: "A host-supplied venue description improved for readability.",
      score: 0,
    });
    mocks.repoCreateVenue.mockResolvedValue("venue_created_123");
    mocks.dispatchNotification.mockResolvedValue(undefined);
    mocks.pingWebSubHub.mockResolvedValue(undefined);
    mocks.revalidatePath.mockReturnValue(undefined);
  });

  it("does not create a venue if the Supabase Auth user cannot be resolved for host promotion", async () => {
    const sync = setupHostRoleSync({ userMissing: true });

    const result = await createVenue(createForm());

    expect(result).toMatchObject({
      success: false,
      error: "Host access could not be activated safely. No listing was created; please retry or contact support.",
    });
    expect(sync.authGetUserById).toHaveBeenCalledWith(actor.uid);
    expect(sync.updateUserById).not.toHaveBeenCalled();
    expect(mocks.enhanceVenueListing).not.toHaveBeenCalled();
    expect(mocks.repoCreateVenue).not.toHaveBeenCalled();
  });

  it("does not create a venue when Supabase role metadata cannot be updated", async () => {
    const sync = setupHostRoleSync({ updateError: true });

    const result = await createVenue(createForm());

    expect(result).toMatchObject({ success: false });
    expect((result as { error: string }).error).toContain("Host access could not be activated safely");
    expect(sync.updateUserById).toHaveBeenCalledWith(actor.uid, {
      app_metadata: { safeFlag: "preserve", role: "host" },
    });
    expect(mocks.repoCreateVenue).not.toHaveBeenCalled();
  });

  it("synchronizes host access before persisting a venue", async () => {
    const sync = setupHostRoleSync();

    const result = await createVenue(createForm());

    expect(result).toMatchObject({
      success: true,
      data: { venueId: "venue_created_123" },
    });
    expect(sync.updateReturning).toHaveBeenCalledWith(expect.anything());
    expect(sync.updateUserById).toHaveBeenCalledTimes(1);
    expect(mocks.repoCreateVenue).toHaveBeenCalledTimes(1);
    expect(sync.updateUserById.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.repoCreateVenue.mock.invocationCallOrder[0],
    );
  });

  it("does not claim a venue when host-role synchronization fails", async () => {
    setupHostRoleSync({ userMissing: true });

    const result = await claimVenue(claimForm());

    expect(result).toMatchObject({
      success: false,
      error: "Host access could not be activated safely. The venue was not claimed; please retry or contact support.",
    });
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("blocks a legacy venue claim while unresolved guest inquiries exist", async () => {
    setupHostRoleSync();
    const venueRows = [{
      id: "venue_unclaimed_123",
      status: "published",
      ownerUid: null,
      deletedAt: null,
      price: "80000.00",
      coverImage: "https://res.cloudinary.com/demo/image/upload/v1/garden.jpg",
      images: ["https://res.cloudinary.com/demo/image/upload/v1/garden.jpg"],
    }];
    const activeBookingRows: Array<{ id: string }> = [];
    const activeLeadRows = [{ id: "lead_new_123", status: "new" }];
    const rowSets = [venueRows, activeBookingRows, activeLeadRows];
    let queryIndex = 0;
    const tx = {
      select: vi.fn(() => {
        const rows = rowSets[queryIndex++] ?? [];
        const forUpdate = vi.fn().mockResolvedValue(rows);
        return {
          from: vi.fn().mockReturnThis(),
          where: vi.fn().mockReturnThis(),
          limit: vi.fn().mockReturnValue({ for: forUpdate }),
        };
      }),
      update: vi.fn(),
    };
    mocks.dbAtomic.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback(tx));

    const result = await claimVenue(claimForm());

    expect(result).toMatchObject({ success: false });
    expect((result as { error: string }).error).toContain("existing guest inquiry or quote");
    expect(tx.select).toHaveBeenCalledTimes(3);
    expect(tx.update).not.toHaveBeenCalled();
  });

  it("synchronizes host access before starting the claim transaction", async () => {
    const sync = setupHostRoleSync();
    mocks.dbAtomic.mockRejectedValue(new Error("claim transaction unavailable"));

    const result = await claimVenue(claimForm());

    expect(result).toMatchObject({ success: false, error: "claim transaction unavailable" });
    expect(sync.updateUserById).toHaveBeenCalledTimes(1);
    expect(mocks.dbAtomic).toHaveBeenCalledTimes(1);
    expect(sync.updateUserById.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.dbAtomic.mock.invocationCallOrder[0],
    );
  });
});
