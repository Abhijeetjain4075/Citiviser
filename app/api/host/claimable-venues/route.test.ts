import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { sql } from "drizzle-orm";

const mocks = vi.hoisted(() => ({ requireAuth: vi.fn(), checkRateLimit: vi.fn(), getClientIP: vi.fn(), getDb: vi.fn(), notExists: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireAuth: mocks.requireAuth }));
vi.mock("@/lib/rateLimit", () => ({ checkRateLimit: mocks.checkRateLimit, getClientIP: mocks.getClientIP }));
vi.mock("@/db/client", () => ({ getDb: mocks.getDb }));
vi.mock("drizzle-orm", async (importOriginal) => {
  const actual = await importOriginal<typeof import("drizzle-orm")>();
  return { ...actual, notExists: mocks.notExists };
});

import { GET } from "./route";

const caller = { uid: "host-123", email: "host@example.test", emailVerified: true, isHost: false, isAdmin: false };
const resultRows = [{ id: "venue_legacy_123", slug: "garden-banquet-123", propertyName: "Garden Banquet", propertyType: "Banquet Hall", listingType: "Venue", city: "Noida", state: "Uttar Pradesh" }];

function setup(rows: unknown[] = resultRows) {
  let count = 0;
  const booking = { from: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis() };
  const lead = { from: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis() };
  const listing = { from: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis(), orderBy: vi.fn().mockReturnThis(), limit: vi.fn().mockResolvedValue(rows) };
  const select = vi.fn(() => (++count === 1 ? booking : count === 2 ? lead : listing));
  mocks.getDb.mockReturnValue({ select });
  return { select, booking, lead, listing };
}
function request(q: string) { return new NextRequest(`https://citiviser.test/api/host/claimable-venues?q=${encodeURIComponent(q)}`); }

describe("GET /api/host/claimable-venues", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuth.mockResolvedValue(caller);
    mocks.checkRateLimit.mockResolvedValue({ allowed: true, backendUnavailable: false, resetAt: Date.now() + 60_000 });
    mocks.getClientIP.mockReturnValue("203.0.113.14");
    mocks.notExists.mockReturnValue(sql`true`);
    setup();
  });

  it("requires authentication and never queries the database for an anonymous caller", async () => {
    mocks.requireAuth.mockRejectedValue(new Error("unauthorized"));
    const response = await GET(request("garden"));
    expect(response.status).toBe(401);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("requires a verified email before returning candidate names", async () => {
    mocks.requireAuth.mockResolvedValue({ ...caller, emailVerified: false });
    const response = await GET(request("garden"));
    expect(response.status).toBe(403);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it.each(["", "ab", "x".repeat(81)])("rejects invalid query lengths before database access", async (q) => {
    const response = await GET(request(q));
    expect(response.status).toBe(400);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("fails closed when the rate-limit store is unavailable", async () => {
    mocks.checkRateLimit.mockResolvedValueOnce({ allowed: false, backendUnavailable: true, resetAt: Date.now() + 60_000 });
    const response = await GET(request("garden"));
    expect(response.status).toBe(503);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("returns a bounded, claim-safe projection and omits private fields", async () => {
    const privateRow = { ...resultRows[0], ownerUid: null, ownerEmail: "private@example.test", ownerPhone: "+919876543210", hostUpiId: "host@upi", deletedAt: null, status: "published" };
    const query = setup([privateRow]);
    const response = await GET(request(" Garden "));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.venues).toEqual([{ id: "venue_legacy_123", slug: "garden-banquet-123", propertyName: "Garden Banquet", category: "Banquet Hall", listingType: "Venue", city: "Noida", state: "Uttar Pradesh" }]);
    expect(body.venues[0]).not.toHaveProperty("ownerEmail");
    expect(body.venues[0]).not.toHaveProperty("ownerPhone");
    expect(body.venues[0]).not.toHaveProperty("hostUpiId");
    expect(query.listing.limit).toHaveBeenCalledWith(20);
    expect(mocks.notExists).toHaveBeenCalledTimes(2);
    expect(mocks.checkRateLimit).toHaveBeenCalledTimes(2);
  });

  it("uses no-store headers and rate limits abusive search", async () => {
    mocks.checkRateLimit.mockResolvedValueOnce({ allowed: false, backendUnavailable: false, resetAt: Date.now() + 30_000 });
    const response = await GET(request("garden"));
    expect(response.status).toBe(429);
    expect(response.headers.get("cache-control")).toContain("no-store");
  });
});
