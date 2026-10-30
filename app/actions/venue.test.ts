import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  requireAdmin: vi.fn(),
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

import { claimVenue, createVenue } from "./venue";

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
  data.set("ownerPhone", "+919876543210");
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
  data.set("ownerPhone", "+919876543210");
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
