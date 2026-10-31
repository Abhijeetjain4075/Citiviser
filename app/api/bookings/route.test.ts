import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  checkRateLimit: vi.fn(),
  getDb: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireAuth: mocks.requireAuth }));
vi.mock("@/db/repo/rateLimit", () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock("@/db/client", () => ({ getDb: mocks.getDb }));

import { GET } from "./route";

function request(role = "guest") {
  return new NextRequest(`https://citiviser.test/api/bookings?role=${role}`);
}

function setupDb(rows: unknown[] = []) {
  const chain = {
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue(rows),
  };
  mocks.getDb.mockReturnValue({ select: vi.fn(() => chain) });
  return chain;
}

describe("GET /api/bookings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuth.mockResolvedValue({
      uid: "customer-123",
      isAdmin: false,
      isHost: false,
    });
    mocks.checkRateLimit.mockResolvedValue({ allowed: true, resetAt: Date.now() + 60_000 });
    setupDb([]);
  });

  it("requires an authenticated caller", async () => {
    mocks.requireAuth.mockRejectedValue(new Error("unauthorized"));

    const response = await GET(request());

    expect(response.status).toBe(401);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("does not expose the host PII projection to an authenticated customer", async () => {
    const response = await GET(request("host"));

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: "Host access required." });
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("allows a verified host role to request the host feed", async () => {
    mocks.requireAuth.mockResolvedValue({
      uid: "host-123",
      isAdmin: false,
      isHost: true,
    });

    const response = await GET(request("host"));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ bookings: [] });
    expect(mocks.getDb).toHaveBeenCalledTimes(1);
  });

  it("allows an administrator to request the host projection", async () => {
    mocks.requireAuth.mockResolvedValue({
      uid: "admin-123",
      isAdmin: true,
      isHost: true,
    });

    const response = await GET(request("host"));

    expect(response.status).toBe(200);
  });

  it("returns 503 when the distributed rate-limit backend is unavailable", async () => {
    mocks.checkRateLimit.mockResolvedValue({
      allowed: false,
      backendUnavailable: true,
      resetAt: Date.now() + 60_000,
    });

    const response = await GET(request("guest"));

    expect(response.status).toBe(503);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("keeps quota exhaustion distinct from a backend outage", async () => {
    mocks.checkRateLimit.mockResolvedValue({
      allowed: false,
      resetAt: Date.now() + 60_000,
    });

    const response = await GET(request("guest"));

    expect(response.status).toBe(429);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });
});
