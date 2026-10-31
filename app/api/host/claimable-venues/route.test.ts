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
vi.mock("@/lib/rateLimit", () => ({
  checkRateLimit: mocks.checkRateLimit,
  getClientIP: mocks.getClientIP,
}));
vi.mock("@/db/client", () => ({ getDb: mocks.getDb }));
vi.mock("drizzle-orm", async (importOriginal) => {
  const actual = await importOriginal<typeof import("drizzle-orm")>();
  return {
    ...actual,
    notExists: mocks.notExists,
  };
});

import { GET } from "./route";

const host = {
  uid: "host-123",
  email: "host@example.test",
  emailVerified: true,
  isHost: false,
  isAdmin: false,
};

const resultRows = [{
  id: "venue_legacy_123",
  slug: "garden-banquet-123",
  propertyName: "Garden Banquet",
  propertyType: "Banquet Hall",
  listingType: "Venue",
  city: "Noida",
  state: "Uttar Pradesh",
}];

function setup(rows: unknown[] = resultRows) {
  let selectCount = 0;
  const bookingSubquery = {
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
  };
  const leadSubquery = {
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
  };
  const listingQuery = {
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue(rows),
  };
  const select = vi.fn(() => {
    selectCount += 1;
    if (selectCount === 1) return bookingSubquery;
    if (selectCount === 2) return leadSubquery;
    return listingQuery;
  });
  mocks.getDb.mockReturnValue({ select });
  return { select, bookingSubquery, leadSubquery, listingQuery };
}

function request(q: string): { nextUrl: URL } {
  return {
    nextUrl: new URL(
      `https://citiviser.test/api/host/claimable-venues?q=${encodeURIComponent(q)}`,
    ),
  };
}

describe("GET /api/host/claimable-venues", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuth.mockResolvedValue(host);
    mocks.checkRateLimit.mockResolvedValue({
      allowed: true,
      backendUnavailable: false,
      resetAt: Date.now() + 60_000,
    });
    mocks.getClientIP.mockReturnValue("203.0.113.14");
    mocks.notExists.mockReturnValue(sql`true`);
    setup();
  });

  it("requires an authenticated caller before any database access", async () => {
    mocks.requireAuth.mockRejectedValue(new Error("unauthorized"));

    const response = await GET(request("garden"));

    expect(response.status).toBe(401);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("requires a verified email before exposing claimable listing details", async () => {
    mocks.requireAuth.mockResolvedValue({ ...host, emailVerified: false });

    const response = await GET(request("garden"));

    expect(response.status).toBe(403);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it.each(["", "ab", "x".repeat(81)])("rejects invalid search terms before database access", async (query) => {
    const response = await GET(request(query));

    expect(response.status).toBe(400);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("fails closed when either search rate-limit backend is unavailable", async () => {
    mocks.checkRateLimit.mockResolvedValueOnce({
      allowed: false,
      backendUnavailable: true,
      resetAt: Date.now() + 60_000,
    });

    const response = await GET(request("garden"));

    expect(response.status).toBe(503);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("returns only the safe claimable listing summary and applies a bounded search", async () => {
    const privateRow = {
      ...resultRows[0],
      ownerUid: null,
      ownerEmail: "private@example.test",
      ownerPhone: "+919876543210",
      hostUpiId: "host@upi",
      deletedAt: null,
      status: "published",
    };
    const { select, bookingSubquery, leadSubquery, listingQuery } = setup([privateRow]);

    const response = await GET(request("  Garden   "));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.venues).toEqual([{
      id: "venue_legacy_123",
      slug: "garden-banquet-123",
      propertyName: "Garden Banquet",
      category: "Banquet Hall",
      listingType: "Venue",
      city: "Noida",
      state: "Uttar Pradesh",
    }]);
    expect(body.venues[0]).not.toHaveProperty("ownerUid");
    expect(body.venues[0]).not.toHaveProperty("ownerEmail");
    expect(body.venues[0]).not.toHaveProperty("ownerPhone");
    expect(body.venues[0]).not.toHaveProperty("hostUpiId");
    expect(body.venues[0]).not.toHaveProperty("deletedAt");
    expect(body.venues[0]).not.toHaveProperty("status");
    expect(select).toHaveBeenCalledTimes(3);
    expect(bookingSubquery.where).toHaveBeenCalledTimes(1);
    expect(leadSubquery.where).toHaveBeenCalledTimes(1);
    expect(listingQuery.limit).toHaveBeenCalledWith(20);
    expect(mocks.notExists).toHaveBeenCalledTimes(2);
    expect(mocks.checkRateLimit).toHaveBeenCalledTimes(2);
  });

  it("does not run a public search when the account is rate limited", async () => {
    mocks.checkRateLimit.mockResolvedValueOnce({
      allowed: false,
      backendUnavailable: false,
      resetAt: Date.now() + 30_000,
    });

    const response = await GET(request("garden"));

    expect(response.status).toBe(429);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(mocks.getDb).not.toHaveBeenCalled();
  });
});
