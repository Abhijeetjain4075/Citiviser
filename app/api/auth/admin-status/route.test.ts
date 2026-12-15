import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAdmin = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth", () => ({
  requireAdmin,
  AuthError: class AuthError extends Error {
    code: string;
    constructor(message: string, code: string) {
      super(message);
      this.code = code;
    }
  },
}));

import { AuthError } from "@/lib/auth";
import { GET } from "./route";

describe("GET /api/auth/admin-status", () => {
  beforeEach(() => {
    requireAdmin.mockReset();
  });

  it("returns only isAdmin:true for a verified administrator", async () => {
    requireAdmin.mockResolvedValue({ uid: "admin-1", email: "admin@example.test", isAdmin: true });
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ isAdmin: true });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("returns only isAdmin:false for a signed-in non-admin", async () => {
    requireAdmin.mockRejectedValue(new AuthError("Admin access required", "FORBIDDEN"));
    const response = await GET();
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ isAdmin: false });
  });

  it("rejects anonymous and invalid sessions", async () => {
    requireAdmin.mockRejectedValue(new AuthError("Missing token", "UNAUTHENTICATED"));
    const response = await GET();
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ isAdmin: false });
  });

  it("fails closed when the profile mirror is unavailable", async () => {
    requireAdmin.mockRejectedValue(new AuthError("Unavailable", "PROFILE_SYNC_UNAVAILABLE"));
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ isAdmin: false, unavailable: true });
  });
});
