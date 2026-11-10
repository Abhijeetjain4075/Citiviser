import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  getDb: vi.fn(),
  dbAtomic: vi.fn(),
  checkRateLimit: vi.fn(),
  getClientIP: vi.fn(),
  assertVerifiedAuthIdentity: vi.fn(),
  generateId: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireAuth: mocks.requireAuth }));
vi.mock("@/db/client", () => ({ getDb: mocks.getDb, dbAtomic: mocks.dbAtomic }));
vi.mock("@/lib/rateLimit", () => ({
  checkRateLimit: mocks.checkRateLimit,
  getClientIP: mocks.getClientIP,
}));
vi.mock("@/lib/hostRole", () => ({ assertVerifiedAuthIdentity: mocks.assertVerifiedAuthIdentity }));
vi.mock("@/lib/id", () => ({ generateId: mocks.generateId }));

import { PATCH } from "./route";

const host = { uid: "host-123", email: "host@example.test", emailVerified: true };
const venueId = "venue-123";

const venue = {
  id: venueId,
  ownerUid: host.uid,
  deletedAt: null,
  status: "pending",
  verified: false,
  listingType: "Venue",
  priceUnit: "per_event",
};

const profile = {
  id: host.uid,
  supabaseUid: host.uid,
  role: "host",
  isHost: true,
  deletedAt: null,
};

function request(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest("https://citiviser.test/api/host/listings", {
    method: "PATCH",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

function setupTransaction(options: {
  venueRow?: Record<string, unknown> | null;
  profileRow?: Record<string, unknown> | null;
  updatedRow?: Record<string, unknown> | null;
} = {}) {
  const selectQueue = [
    options.venueRow === undefined ? venue : options.venueRow,
    options.profileRow === undefined ? profile : options.profileRow,
  ];
  const insertValues = vi.fn().mockResolvedValue(undefined);
  const returned = options.updatedRow === null ? [] : [options.updatedRow ?? {
    id: venueId,
    status: "pending",
    verified: false,
  }];
  const returning = vi.fn().mockResolvedValue(returned);
  const whereUpdate = vi.fn().mockReturnValue({ returning });
  const set = vi.fn().mockReturnValue({ where: whereUpdate });
  const tx = {
    select: vi.fn(() => {
      const row = selectQueue.shift() ?? null;
      return {
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        for: vi.fn().mockResolvedValue(row ? [row] : []),
      };
    }),
    update: vi.fn(() => ({ set })),
    insert: vi.fn(() => ({ values: insertValues })),
  };
  mocks.dbAtomic.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) =>
    callback(tx)
  );
  return { tx, set, whereUpdate, returning, insertValues };
}

describe("PATCH /api/host/listings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuth.mockResolvedValue(host);
    mocks.assertVerifiedAuthIdentity.mockResolvedValue(undefined);
    mocks.generateId.mockReturnValue("audit_123456789");
    mocks.getClientIP.mockReturnValue("203.0.113.44");
    mocks.checkRateLimit.mockResolvedValue({
      allowed: true,
      remaining: 23,
      resetAt: Date.now() + 60_000,
      backendUnavailable: false,
    });
  });

  it("requires authentication before accessing the database", async () => {
    mocks.requireAuth.mockRejectedValue(new Error("unauthorized"));

    const response = await PATCH(request({ id: venueId, images: [] }));

    expect(response.status).toBe(401);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("requires a current verified Auth email before writing", async () => {
    mocks.requireAuth.mockResolvedValue({ ...host, emailVerified: false });

    const response = await PATCH(request({ id: venueId, images: [] }));

    expect(response.status).toBe(403);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
    expect(mocks.assertVerifiedAuthIdentity).not.toHaveBeenCalled();
  });

  it("applies independent fail-closed account and IP write budgets", async () => {
    const state = setupTransaction();

    const response = await PATCH(request({ id: venueId, images: [] }));

    expect(response.status).toBe(200);
    expect(mocks.checkRateLimit).toHaveBeenCalledTimes(2);
    expect(mocks.checkRateLimit).toHaveBeenCalledWith(expect.objectContaining({
      key: `host-listings:write:user:${host.uid}`,
      max: 24,
      windowMs: 60_000,
      failClosed: true,
    }));
    expect(mocks.checkRateLimit).toHaveBeenCalledWith(expect.objectContaining({
      key: "host-listings:write:ip:203.0.113.44",
      max: 36,
      windowMs: 60_000,
      failClosed: true,
    }));
    expect(state.tx.update).toHaveBeenCalledTimes(1);
  });

  it("fails closed without touching listings when rate-limit storage is unavailable", async () => {
    mocks.checkRateLimit
      .mockResolvedValueOnce({ allowed: false, remaining: 0, resetAt: Date.now() + 60_000, backendUnavailable: true })
      .mockResolvedValueOnce({ allowed: true, remaining: 10, resetAt: Date.now() + 60_000, backendUnavailable: false });

    const response = await PATCH(request({ id: venueId, images: [] }));

    expect(response.status).toBe(503);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("rejects oversized bodies before database access", async () => {
    const response = await PATCH(request({
      id: venueId,
      images: ["https://images.unsplash.com/" + "x".repeat(16_500)],
    }));

    expect(response.status).toBe(413);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("rejects invalid image URLs, excessive counts and client ownership/status overrides", async () => {
    const invalidUrl = await PATCH(request({ id: venueId, images: ["http://images.unsplash.com/a.png"] }));
    expect(invalidUrl.status).toBe(400);

    const unapprovedHost = await PATCH(request({ id: venueId, images: ["https://attacker.example.test/image.png"] }));
    expect(unapprovedHost.status).toBe(400);

    const tooMany = await PATCH(request({
      id: venueId,
      images: Array.from({ length: 13 }, (_, i) => `https://images.unsplash.com/${i}.png`),
    }));
    expect(tooMany.status).toBe(400);

    const ownerOverride = await PATCH(request({ id: venueId, images: [], ownerUid: "attacker-controlled" }));
    expect(ownerOverride.status).toBe(400);

    const publicationOverride = await PATCH(request({ id: venueId, status: "published", verified: true }));
    expect(publicationOverride.status).toBe(400);

    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("updates only an active canonical owner's listing and writes an audit event", async () => {
    const state = setupTransaction();

    const response = await PATCH(request({
      id: venueId,
      ownerName: "Updated Host",
      ownerPhone: "9876543210",
      hostUpiId: "host@bank",
      price: 25000,
      priceUnit: "per_event",
      description: "A clear and accurate description of the property and included amenities.",
      address: "Plot 10, Sector 18",
      city: "Noida",
      state: "Uttar Pradesh",
      pincode: "201301",
    }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      status: "pending",
      verified: false,
      publicationReviewRequired: true,
    });
    expect(mocks.assertVerifiedAuthIdentity).toHaveBeenCalledWith(host.uid, host.email);
    expect(state.set).toHaveBeenCalledWith(expect.objectContaining({
      ownerName: "Updated Host",
      ownerPhone: "9876543210",
      hostUpiId: "host@bank",
      price: 25000,
      priceUnit: "per_event",
      ownerEmail: host.email,
    }));
    expect(state.insertValues).toHaveBeenCalledWith(expect.objectContaining({
      actorUid: host.uid,
      action: "venue.owner_updated",
      targetType: "venue",
      targetId: venueId,
      metadata: expect.objectContaining({
        publicationReviewInvalidated: false,
        statusAfter: "pending",
      }),
    }));
  });

  it("forces a previously published or verified listing back to pending on material edits", async () => {
    const state = setupTransaction({
      venueRow: { ...venue, status: "published", verified: true },
      updatedRow: { id: venueId, status: "pending", verified: false },
    });

    const response = await PATCH(request({
      id: venueId,
      ownerPhone: "9876543210",
    }));

    expect(response.status).toBe(200);
    expect(state.set).toHaveBeenCalledWith(expect.objectContaining({
      status: "pending",
      verified: false,
    }));
    expect(await response.json()).toMatchObject({
      status: "pending",
      verified: false,
      publicationReviewRequired: true,
    });
    expect(state.insertValues).toHaveBeenCalledWith(expect.objectContaining({
      metadata: expect.objectContaining({ publicationReviewInvalidated: true }),
    }));
  });

  it("rejects a price unit that does not match the actual listing type", async () => {
    setupTransaction({ venueRow: { ...venue, listingType: "Stay" } });

    const response = await PATCH(request({
      id: venueId,
      priceUnit: "per_event",
    }));

    expect(response.status).toBe(400);
    expect(mocks.dbAtomic).toHaveBeenCalledTimes(1);
  });

  it("returns a non-enumerating 404 when the listing is not owned by this host", async () => {
    const state = setupTransaction({ venueRow: { ...venue, ownerUid: "another-host" } });

    const response = await PATCH(request({ id: venueId, images: [] }));

    expect(response.status).toBe(404);
    expect(state.tx.update).not.toHaveBeenCalled();
  });

  it("fails closed when the public profile is not a canonical host", async () => {
    const state = setupTransaction({ profileRow: { ...profile, supabaseUid: "legacy-firebase-uid" } });

    const response = await PATCH(request({ id: venueId, images: [] }));

    expect(response.status).toBe(400);
    expect(state.tx.update).not.toHaveBeenCalled();
  });

  it("does not cache owner-specific responses", async () => {
    setupTransaction();
    const response = await PATCH(request({ id: venueId, images: [] }));

    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
});
