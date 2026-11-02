import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { PgDialect } from "drizzle-orm/pg-core";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  getDb: vi.fn(),
  checkRateLimit: vi.fn(),
  getClientIP: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireAuth: mocks.requireAuth }));
vi.mock("@/db/client", () => ({ getDb: mocks.getDb }));
vi.mock("@/lib/rateLimit", () => ({
  checkRateLimit: mocks.checkRateLimit,
  getClientIP: mocks.getClientIP,
}));

import { GET, PATCH } from "./route";

const host = { uid: "host-123", email: "host@example.test" };
const venueId = "venue-123";

function request(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest("https://citiviser.test/api/host/listings", {
    method: "PATCH",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

function setup(returnedRows: Array<{ id: string }> = [{ id: venueId }]) {
  const returning = vi.fn().mockResolvedValue(returnedRows);
  const where = vi.fn().mockReturnValue({ returning });
  const set = vi.fn().mockReturnValue({ where });
  const update = vi.fn().mockReturnValue({ set });
  const db = { update, select: vi.fn() };
  mocks.getDb.mockReturnValue(db);
  return { db, update, set, where, returning };
}

describe("PATCH /api/host/listings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuth.mockResolvedValue(host);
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
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("applies independent fail-closed account and IP write budgets", async () => {
    setup();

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
  });

  it("fails closed without reading or writing listings when rate-limit storage is unavailable", async () => {
    mocks.checkRateLimit
      .mockResolvedValueOnce({
        allowed: false,
        remaining: 0,
        resetAt: Date.now() + 60_000,
        backendUnavailable: true,
      })
      .mockResolvedValueOnce({
        allowed: true,
        remaining: 10,
        resetAt: Date.now() + 60_000,
        backendUnavailable: false,
      });

    const response = await PATCH(request({ id: venueId, images: [] }));

    expect(response.status).toBe(503);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("rejects oversized bodies before database access", async () => {
    const response = await PATCH(request({
      id: venueId,
      images: ["https://images.example.test/" + "x".repeat(16_500)],
    }));

    expect(response.status).toBe(413);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("rejects invalid image URLs, excessive image counts and unknown fields", async () => {
    const invalidUrl = await PATCH(request({ id: venueId, images: ["http://images.example.test/a.png"] }));
    expect(invalidUrl.status).toBe(400);

    const unapprovedHost = await PATCH(request({
      id: venueId,
      images: ["https://attacker.example.test/image.png"],
    }));
    expect(unapprovedHost.status).toBe(400);

    const tooMany = await PATCH(request({
      id: venueId,
      images: Array.from({ length: 13 }, (_, i) => `https://images.example.test/${i}.png`),
    }));
    expect(tooMany.status).toBe(400);

    const extraField = await PATCH(request({
      id: venueId,
      images: [],
      ownerUid: "attacker-controlled",
    }));
    expect(extraField.status).toBe(400);

    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("writes only when the same atomic UPDATE matches id, current owner and non-deleted state", async () => {
    const state = setup();

    const response = await PATCH(request({
      id: venueId,
      images: ["https://images.example.test/cover.png"],
      coverImage: "https://images.example.test/cover.png",
    }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(state.db.select).not.toHaveBeenCalled();
    expect(state.update).toHaveBeenCalledTimes(1);
    expect(state.set).toHaveBeenCalledWith(expect.objectContaining({
      images: ["https://images.example.test/cover.png"],
      coverImage: "https://images.example.test/cover.png",
    }));

    const query = new PgDialect().sqlToQuery(state.where.mock.calls[0][0]);
    expect(query.sql).toContain('"venues"."id"');
    expect(query.sql).toContain('"venues"."owner_uid"');
    expect(query.sql).toContain('"venues"."deleted_at"');
    expect(query.params).toEqual([venueId, host.uid]);
    expect(state.returning).toHaveBeenCalledTimes(1);
  });

  it("returns a non-enumerating 404 when ownership changed before the update", async () => {
    // A row transfer/deletion between requests causes the conditional UPDATE
    // to match nothing; there is no separate SELECT/UPDATE race window.
    const state = setup([]);

    const response = await PATCH(request({ id: venueId, images: [] }));

    expect(response.status).toBe(404);
    expect(state.db.select).not.toHaveBeenCalled();
    expect(state.update).toHaveBeenCalledTimes(1);
    expect(state.returning).toHaveBeenCalledTimes(1);
  });

  it("does not cache owner-specific responses", async () => {
    const state = setup();
    const response = await PATCH(request({ id: venueId, images: [] }));

    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(state.db.select).not.toHaveBeenCalled();
  });
});
