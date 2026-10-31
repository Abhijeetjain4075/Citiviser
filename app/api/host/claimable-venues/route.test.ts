import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { sql } from "drizzle-orm";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  checkRateLimit: vi.fn(),
  getClientIP: vi.fn(),
  getDb: vi.fn(),
  notExists: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ requireAuth: mocks.requireAuth }));
vi.mock("@/lib/rateLimit", () => ({ checkRateLimit: mocks.checkRateLimit, getClientIP: mocks.getClientIP }));
vi.mock("@/db/client", () => ({ getDb: mocks.getDb }));
vi.mock("drizzle-orm", async (importOriginal) => {
  const actual = await importOriginal<typeof import("drizzle-orm")>();
  return { ...actual, notExists: mocks.notExists };
});

import { GET } from "./route";

const host = { uid: "host-123", email: "host@example.test", emailVerified: true };
const rows = [{
  id: "venue_legacy_123", propertyName: "Garden Banquet", propertyType: "Banquet Hall",
  listingType: "Venue", city: "Noida", state: "Uttar Pradesh",
}];

function setup(resultRows: unknown[] = rows) {
  let selectCount = 0;
  const bookingQuery = { from: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis() };
  const leadQuery = { from: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis() };
  const listingQuery = {
    from: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(), limit: vi.fn().mockResolvedValue(resultRows),
  };
  const select = vi.fn(() => {
    selectCount += 1;
    return selectCount === 1 ? bookingQuery : selectCount === 2 ? leadQuery : listingQuery;
  });
  mocks.getDb.mockReturnValue({ select });
  return { select, bookingQuery, leadQuery, listingQuery };
}

function request(query: string) {
  return new NextRequest(`https://citiviser.test/api/host/claimable-venues?q=${encodeURIComponent(query)}`);
}

describe("GET /api/host/claimable-venues", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuth.mockResolvedValue(host);
    mocks.checkRateLimit.mockResolvedValue({ allowed: true, remaining: 10, resetAt: Date.now() + 60_000 });
    mocks.getClientIP.mockReturnValue("203.0.113.14");
    mocks.notExists.mockReturnValue(sql`true`);
    setup();
  });

  it("requires a verified signed-in account before querying inventory", async () => {
    mocks.requireAuth.mockRejectedValue(new Error("unauthorized"));
    expect((await GET(request("garden"))).status).toBe(401);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("rejects unverified email before database access", async () => {
    mocks.requireAuth.mockResolvedValue({ ...host, emailVerified: false });
    expect((await GET(request("garden"))).status).toBe(403);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it.each(["", "ab", "x".repeat(81)])("rejects invalid query length", async (query) => {
    expect((await GET(request(query))).status).toBe(400);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("returns 503 when the fail-closed rate-limit backend is unavailable", async () => {
    mocks.checkRateLimit.mockResolvedValueOnce({ allowed: false, remaining: 0, resetAt: Date.now() + 60_000, backendUnavailable: true });
    expect((await GET(request("garden"))).status).toBe(503);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("returns 429 when the verified account has exceeded its search budget", async () => {
    mocks.checkRateLimit.mockResolvedValueOnce({ allowed: false, remaining: 0, resetAt: Date.now() + 60_000, backendUnavailable: false });
    expect((await GET(request("garden"))).status).toBe(429);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("returns a bounded, claim-safe summary without host or payment fields", async () => {
    const privateRow = {
      ...rows[0], ownerUid: null, ownerEmail: "private@example.test",
      ownerPhone: "+919876543210", hostUpiId: "host@upi", status: "published",
    };
    const query = setup([privateRow]);
    const response = await GET(request("  Garden   "));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.venues).toEqual([{
      id: "venue_legacy_123", propertyName: "Garden Banquet", category: "Banquet Hall",
      listingType: "Venue", city: "Noida", state: "Uttar Pradesh",
    }]);
    expect(body.venues[0]).not.toHaveProperty("ownerEmail");
    expect(body.venues[0]).not.toHaveProperty("ownerPhone");
    expect(body.venues[0]).not.toHaveProperty("hostUpiId");
    expect(query.select).toHaveBeenCalledTimes(3);
    expect(query.listingQuery.limit).toHaveBeenCalledWith(20);
    expect(mocks.notExists).toHaveBeenCalledTimes(2);
    expect(mocks.checkRateLimit).toHaveBeenCalledTimes(2);
  });
});
