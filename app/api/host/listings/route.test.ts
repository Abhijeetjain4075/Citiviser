import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  checkRateLimit: vi.fn(),
  getClientIP: vi.fn(),
  getDb: vi.fn(),
  dbAtomic: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireAuth: mocks.requireAuth }));
vi.mock("@/lib/rateLimit", () => ({
  checkRateLimit: mocks.checkRateLimit,
  getClientIP: mocks.getClientIP,
}));
vi.mock("@/db/client", () => ({ getDb: mocks.getDb }));
vi.mock("@/db/transaction", () => ({ dbAtomic: mocks.dbAtomic }));

import { GET, PATCH } from "./route";

const actor = { uid: "host-123", email: "host@example.test", isHost: true, isAdmin: false };
const imageA = "https://res.cloudinary.com/demo/image/upload/v1/venue-a.jpg";
const imageB = "https://res.cloudinary.com/demo/image/upload/v1/venue-b.jpg";
const venue = {
  id: "venue_abc123",
  ownerUid: actor.uid,
  status: "published",
  images: [imageA],
  coverImage: imageA,
};

function request(
  body: string,
  headers: Record<string, string> = {
    origin: "https://citiviser.test",
    "content-type": "application/json",
  },
) {
  return new Request("https://citiviser.test/api/host/listings", {
    method: "PATCH",
    headers,
    body,
  }) as unknown as NextRequest;
}

function setupTransaction(
  selectedVenue: typeof venue | null = venue,
  options: { updateRows?: Array<{ id: string }>; auditFailure?: boolean } = {},
) {
  const selectChain = {
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    for: vi.fn().mockResolvedValue(selectedVenue ? [selectedVenue] : []),
  };
  const updateChain = {
    set: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    returning: vi.fn().mockResolvedValue(options.updateRows ?? [{ id: venue.id }]),
  };
  const insertChain = {
    values: vi.fn().mockImplementation(() => {
      if (options.auditFailure) throw new Error("audit insert failed");
      return Promise.resolve();
    }),
  };
  const tx = {
    select: vi.fn(() => selectChain),
    update: vi.fn(() => updateChain),
    insert: vi.fn(() => insertChain),
  };
  mocks.dbAtomic.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback(tx));
  return { tx, selectChain, updateChain, insertChain };
}

function setupListingsRead(rows: unknown[] = [], evidenceRows: unknown[] = []) {
  let selectCount = 0;
  const venueChain = {
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue(rows),
  };
  const evidenceChain = {
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue(evidenceRows),
    // Drizzle select builders are thenable even when no LIMIT clause is used.
    then: (resolve: (value: unknown[]) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(evidenceRows).then(resolve, reject),
  };
  const select = vi.fn(() => {
    selectCount += 1;
    return selectCount === 1 ? venueChain : evidenceChain;
  });
  mocks.getDb.mockReturnValue({ select });
  return { chain: venueChain, evidenceChain, select };
}

describe("PATCH /api/host/listings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuth.mockResolvedValue(actor);
    mocks.checkRateLimit.mockResolvedValue({ allowed: true, resetAt: Date.now() + 60_000 });
    mocks.getClientIP.mockReturnValue("203.0.113.20");
    setupTransaction();
  });

  it("rejects authenticated customers before host listing reads", async () => {
    mocks.requireAuth.mockResolvedValue({
      uid: "customer-456",
      email: "customer@example.test",
      isHost: false,
      isAdmin: false,
    });

    const response = await GET(request("https://citiviser.test/api/host/listings"));

    expect(response.status).toBe(403);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("denies customer PATCH requests before checking quota or entering a transaction", async () => {
    mocks.requireAuth.mockResolvedValue({
      uid: "customer-456",
      email: "customer@example.test",
      isHost: false,
      isAdmin: false,
    });

    const response = await PATCH(request(JSON.stringify({
      id: venue.id,
      images: [imageA, imageB],
    })));

    expect(response.status).toBe(403);
    expect(mocks.checkRateLimit).not.toHaveBeenCalled();
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("allows a host to read a bounded listings page", async () => {
    const { chain, select } = setupListingsRead([]);

    const response = await GET(new Request("https://citiviser.test/api/host/listings") as unknown as NextRequest);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ venues: [] });
    expect(select).toHaveBeenCalledTimes(1);
    expect(chain.limit).toHaveBeenCalledWith(200);
    expect(mocks.checkRateLimit).toHaveBeenCalledTimes(2);
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("returns only a safe evidence status summary to the owning host", async () => {
    const evidence = {
      venueId: venue.id,
      method: "official_website",
      status: "pending_review",
      fileSize: 512,
      createdAt: new Date("2026-10-31T10:00:00.000Z"),
      reviewedAt: null,
    };
    const { select } = setupListingsRead([venue], [evidence]);

    const response = await GET(new Request("https://citiviser.test/api/host/listings") as unknown as NextRequest);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.venues).toHaveLength(1);
    expect(body.venues[0].authorityEvidence).toHaveLength(1);
    const hostEvidence = body.venues[0].authorityEvidence[0];

    expect(hostEvidence).toMatchObject({
      method: "official_website",
      status: "pending_review",
      fileSize: 512,
      reviewedAt: null,
    });
    expect(hostEvidence).not.toHaveProperty("objectPath");
    expect(hostEvidence).not.toHaveProperty("sha256");
    expect(hostEvidence).not.toHaveProperty("createdBy");
    expect(select).toHaveBeenCalledTimes(2);
  });

  it("fails closed when the host listing read limiter is unavailable", async () => {
    mocks.checkRateLimit.mockResolvedValueOnce({
      allowed: false,
      backendUnavailable: true,
      resetAt: Date.now() + 60_000,
    });

    const response = await GET(new Request("https://citiviser.test/api/host/listings") as unknown as NextRequest);

    expect(response.status).toBe(503);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated callers before database work", async () => {
    mocks.requireAuth.mockRejectedValue(new Error("unauthorized"));

    const response = await PATCH(request(JSON.stringify({
      id: venue.id,
      images: [imageA, imageB],
    })));

    expect(response.status).toBe(401);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("rejects missing and cross-origin Origin headers", async () => {
    const body = JSON.stringify({ id: venue.id, images: [imageA] });
    const missingOrigin = await PATCH(request(body, { "content-type": "application/json" }));
    const crossOrigin = await PATCH(request(body, {
      origin: "https://attacker.example",
      "content-type": "application/json",
    }));

    expect(missingOrigin.status).toBe(403);
    expect(crossOrigin.status).toBe(403);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("rejects unsupported media types", async () => {
    const response = await PATCH(request(JSON.stringify({
      id: venue.id,
      images: [imageA],
    }), {
      origin: "https://citiviser.test",
      "content-type": "text/plain",
    }));

    expect(response.status).toBe(415);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("rejects unknown fields, unsupported hosts, duplicates and over-limit galleries", async () => {
    const unknownField = await PATCH(request(JSON.stringify({
      id: venue.id,
      images: [imageA],
      ownerUid: "attacker",
    })));
    const foreignHost = await PATCH(request(JSON.stringify({
      id: venue.id,
      images: ["https://attacker.example/venue.jpg"],
    })));
    const duplicate = await PATCH(request(JSON.stringify({
      id: venue.id,
      images: [imageA, imageA],
    })));
    const tooMany = await PATCH(request(JSON.stringify({
      id: venue.id,
      images: Array.from({ length: 13 }, (_, index) =>
        `https://res.cloudinary.com/demo/image/upload/v1/venue-${index}.jpg`),
    })));

    expect(unknownField.status).toBe(400);
    expect(foreignHost.status).toBe(400);
    expect(duplicate.status).toBe(400);
    expect(tooMany.status).toBe(400);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("rejects requests when either distributed rate-limit check fails closed", async () => {
    mocks.checkRateLimit.mockResolvedValueOnce({
      allowed: false,
      backendUnavailable: true,
      resetAt: Date.now() + 60_000,
    });

    const response = await PATCH(request(JSON.stringify({
      id: venue.id,
      images: [imageA],
    })));

    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBeTruthy();
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("returns 404 for a missing or deleted listing", async () => {
    setupTransaction(null);

    const response = await PATCH(request(JSON.stringify({
      id: venue.id,
      images: [imageA],
    })));

    expect(response.status).toBe(404);
  });

  it("returns 403 when the authenticated user does not own the listing", async () => {
    setupTransaction({ ...venue, ownerUid: "another-host" });

    const response = await PATCH(request(JSON.stringify({
      id: venue.id,
      images: [imageA, imageB],
    })));

    expect(response.status).toBe(403);
    expect(mocks.dbAtomic).toHaveBeenCalledTimes(1);
  });

  it("does not allow a published listing to lose its final image and cover", async () => {
    const { tx } = setupTransaction(venue);

    const response = await PATCH(request(JSON.stringify({
      id: venue.id,
      images: [],
      coverImage: null,
    })));

    expect(response.status).toBe(409);
    expect(tx.update).not.toHaveBeenCalled();
    expect(tx.insert).not.toHaveBeenCalled();
  });

  it("atomically updates the gallery and writes an audit event", async () => {
    const { tx, updateChain, insertChain } = setupTransaction(venue);

    const response = await PATCH(request(JSON.stringify({
      id: venue.id,
      images: [imageB],
      coverImage: imageB,
    })));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ ok: true, changed: true, coverImage: imageB });
    expect(updateChain.set).toHaveBeenCalledWith(expect.objectContaining({
      images: [imageB],
      coverImage: imageB,
    }));
    expect(insertChain.values).toHaveBeenCalledWith(expect.objectContaining({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: "venue.gallery_updated",
      targetType: "venue",
      targetId: venue.id,
      metadata: expect.objectContaining({
        previousImageCount: 1,
        newImageCount: 1,
        coverChanged: true,
      }),
    }));
    expect(tx.update).toHaveBeenCalledTimes(1);
    expect(tx.insert).toHaveBeenCalledTimes(1);
  });

  it("fails the gallery update when the audit insert fails", async () => {
    const { tx } = setupTransaction(venue, { auditFailure: true });

    const response = await PATCH(request(JSON.stringify({
      id: venue.id,
      images: [imageB],
      coverImage: imageB,
    })));

    expect(response.status).toBe(503);
    expect(tx.update).toHaveBeenCalledTimes(1);
    expect(tx.insert).toHaveBeenCalledTimes(1);
  });

  it("does not write duplicate audit events for an unchanged gallery", async () => {
    const { tx } = setupTransaction(venue);

    const response = await PATCH(request(JSON.stringify({
      id: venue.id,
      images: [imageA],
      coverImage: imageA,
    })));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ ok: true, changed: false });
    expect(tx.update).not.toHaveBeenCalled();
    expect(tx.insert).not.toHaveBeenCalled();
  });

  it("returns a conflict when the conditional update affects no row", async () => {
    setupTransaction(venue, { updateRows: [] });

    const response = await PATCH(request(JSON.stringify({
      id: venue.id,
      images: [imageB],
      coverImage: imageB,
    })));

    expect(response.status).toBe(404);
  });
});
