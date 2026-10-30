import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  checkRateLimit: vi.fn(),
  listNotifications: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireAuth: mocks.requireAuth }));
vi.mock("@/db/repo/rateLimit", () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock("@/db/repo/notifications", () => ({ listNotifications: mocks.listNotifications }));

import { GET } from "./route";

describe("GET /api/notifications", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuth.mockResolvedValue({ uid: "user-123" });
    mocks.checkRateLimit.mockResolvedValue({ allowed: true, resetAt: Date.now() + 60_000 });
    mocks.listNotifications.mockResolvedValue([{ id: "notification-1" }]);
  });

  it("rejects unauthenticated callers before quota or database work", async () => {
    mocks.requireAuth.mockRejectedValue(new Error("unauthorized"));

    const response = await GET();

    expect(response.status).toBe(401);
    expect(mocks.checkRateLimit).not.toHaveBeenCalled();
    expect(mocks.listNotifications).not.toHaveBeenCalled();
  });

  it("fails closed when the per-user quota store is unavailable", async () => {
    mocks.checkRateLimit.mockResolvedValue({
      allowed: false,
      backendUnavailable: true,
      resetAt: Date.now() + 60_000,
    });

    const response = await GET();

    expect(response.status).toBe(503);
    expect(mocks.listNotifications).not.toHaveBeenCalled();
  });

  it("applies a per-account quota before fetching notifications", async () => {
    const response = await GET();

    expect(response.status).toBe(200);
    expect(mocks.checkRateLimit).toHaveBeenCalledWith(expect.objectContaining({
      key: "notifications:list:user-123",
      max: 120,
      windowMs: 60_000,
      failClosed: true,
    }));
    expect(mocks.listNotifications).toHaveBeenCalledWith("user-123", 50);
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("returns service unavailable when notification storage fails", async () => {
    mocks.listNotifications.mockRejectedValue(new Error("database unavailable"));

    const response = await GET();

    expect(response.status).toBe(503);
    expect(response.headers.get("vary")).toContain("Authorization");
  });
});
