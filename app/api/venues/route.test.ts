import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  getDb: vi.fn(),
  checkRateLimit: vi.fn(),
  getClientIP: vi.fn(),
}));

vi.mock("@/db/client", () => ({ getDb: mocks.getDb }));
vi.mock("@/lib/rateLimit", () => ({
  checkRateLimit: mocks.checkRateLimit,
  getClientIP: mocks.getClientIP,
}));

import { GET } from "./route";

function request(url = "https://citiviser.test/api/venues?limit=12") {
  return new NextRequest(url);
}

function setup(rows: unknown[] = []) {
  const query = {
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue(rows),
  };
  const select = vi.fn(() => query);
  mocks.getDb.mockReturnValue({ select });
  return { select, query };
}

describe("GET /api/venues", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkRateLimit.mockResolvedValue({ allowed: true, resetAt: Date.now() + 60_000 });
    mocks.getClientIP.mockReturnValue("203.0.113.41");
    setup([]);
  });

  it("fails closed when the public catalogue limiter is unavailable", async () => {
    mocks.checkRateLimit.mockResolvedValue({
      allowed: false,
      backendUnavailable: true,
      resetAt: Date.now() + 60_000,
    });

    const response = await GET(request());

    expect(response.status).toBe(503);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("returns 429 when the IP request budget is exhausted", async () => {
    mocks.checkRateLimit.mockResolvedValue({
      allowed: false,
      resetAt: Date.now() + 60_000,
    });

    const response = await GET(request());

    expect(response.status).toBe(429);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("uses the trusted IP key, with a bounded one-minute quota", async () => {
    await GET(request());

    expect(mocks.checkRateLimit).toHaveBeenCalledWith(expect.objectContaining({
      key: "public-venues:list:203.0.113.41",
      max: 60,
      windowMs: 60_000,
      failClosed: true,
    }));
  });

  it("does not query the database for an unsupported category", async () => {
    const response = await GET(request("https://citiviser.test/api/venues?category=NotARealCategory"));

    expect(response.status).toBe(400);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("returns the explicit public projection without caching private results", async () => {
    setup([{ id: "venue_1", propertyName: "Garden Banquet", verified: true }]);

    const response = await GET(request());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ venues: [{ id: "venue_1", propertyName: "Garden Banquet", verified: true }] });
    expect(response.headers.get("cache-control")).toContain("no-store");
  });
});
