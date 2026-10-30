import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  pingDb: vi.fn<() => Promise<boolean>>(),
  checkRateLimit: vi.fn(),
  getClientIP: vi.fn(),
}));

vi.mock("@/db/transaction", () => ({ pingDb: mocks.pingDb }));
vi.mock("@/lib/rateLimit", () => ({
  checkRateLimit: mocks.checkRateLimit,
  getClientIP: mocks.getClientIP,
}));

import { GET } from "./route";

function request(): NextRequest {
  return new Request("https://citiviser.test/api/health") as unknown as NextRequest;
}

describe("GET /api/health", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.pingDb.mockResolvedValue(true);
    mocks.checkRateLimit.mockResolvedValue({ allowed: true });
    mocks.getClientIP.mockReturnValue("192.0.2.10");
  });

  it("returns 200 only when the PostgreSQL ping succeeds", async () => {
    mocks.pingDb.mockResolvedValue(true);

    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.checks.postgres.ok).toBe(true);
    expect(response.headers.get("cache-control")).toBe("no-store, max-age=0");
  });

  it("returns 503 when pingDb resolves false instead of reporting a false healthy status", async () => {
    mocks.pingDb.mockResolvedValue(false);

    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.ok).toBe(false);
    expect(body.checks.postgres).toMatchObject({
      ok: false,
      error: "Database connection unavailable",
    });
  });

  it("returns 503 when the PostgreSQL ping rejects", async () => {
    mocks.pingDb.mockRejectedValue(new Error("connection refused"));

    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.ok).toBe(false);
    expect(body.checks.postgres).toMatchObject({ ok: false, error: "Database connection unavailable" });
  });

  it("does not ping PostgreSQL when the caller is rate limited", async () => {
    mocks.checkRateLimit.mockResolvedValue({ allowed: false });

    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(429);
    expect(body).toEqual({ ok: false, error: "Rate limited" });
    expect(mocks.pingDb).not.toHaveBeenCalled();
  });
});
