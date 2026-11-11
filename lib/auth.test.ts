import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  ensureUserRow: vi.fn(),
  getServerClaims: vi.fn(),
  isBootstrapAdmin: vi.fn(),
  getBootstrapAdminEmail: vi.fn(),
}));

vi.mock("server-only", () => ({}));
class IdentityMappingConflictError extends Error {
  constructor() {
    super("Supabase UID is already mapped to legacy profile(s)");
    this.name = "IdentityMappingConflictError";
  }
}

vi.mock("@/lib/supabase/mirror", () => ({
  ensureUserRow: mocks.ensureUserRow,
  IdentityMappingConflictError,
}));
vi.mock("@/lib/supabase/server", () => ({
  getServerClaims: mocks.getServerClaims,
}));
vi.mock("@/lib/authCookies", () => ({
  isBootstrapAdmin: mocks.isBootstrapAdmin,
  getBootstrapAdminEmail: mocks.getBootstrapAdminEmail,
}));

import { requireApiAuth, requireAuth } from "./auth";

const claims = {
  sub: "supabase-user-123",
  email: "person@example.test",
  email_verified: true,
  app_metadata: { role: "customer" },
  user_metadata: { full_name: "Test Person" },
};

describe("canonical profile synchronization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getServerClaims.mockResolvedValue(claims);
    mocks.ensureUserRow.mockResolvedValue(undefined);
    mocks.isBootstrapAdmin.mockReturnValue(false);
    mocks.getBootstrapAdminEmail.mockReturnValue("");
  });

  it("returns an authenticated caller only after canonical profile synchronization", async () => {
    await expect(requireAuth()).resolves.toMatchObject({
      uid: claims.sub,
      email: claims.email,
      emailVerified: true,
      isAdmin: false,
      isHost: false,
    });
    expect(mocks.ensureUserRow).toHaveBeenCalledWith(expect.objectContaining({
      uid: claims.sub,
      email: claims.email,
      role: "customer",
    }));
  });

  it("fails closed with a stable typed error when profile synchronization fails", async () => {
    mocks.ensureUserRow.mockRejectedValue(new Error("database synchronization failed"));

    await expect(requireAuth()).rejects.toMatchObject({
      name: "AuthError",
      code: "PROFILE_SYNC_UNAVAILABLE",
      message: "Account setup is temporarily unavailable. Please try again.",
    });
  });

  it("returns a non-retryable manual-review error for identity mapping conflicts", async () => {
    mocks.ensureUserRow.mockRejectedValue(new IdentityMappingConflictError());

    await expect(requireAuth()).rejects.toMatchObject({
      name: "AuthError",
      code: "IDENTITY_REVIEW_REQUIRED",
      message: "Your account needs a manual identity review before access can be restored. Please contact Citiviser support.",
    });
  });

  it("maps identity mapping conflicts to 409 rather than a retryable 503", async () => {
    mocks.ensureUserRow.mockRejectedValue(new IdentityMappingConflictError());
    const logSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await requireApiAuth(new Request("https://citiviser.test/api/private"));
    expect(response).toBeInstanceOf(Response);
    const apiResponse = response as Response;
    expect(apiResponse.status).toBe(409);
    expect(apiResponse.headers.get("Retry-After")).toBeNull();
    expect(apiResponse.headers.get("Cache-Control")).toBe("no-store");

    await expect(apiResponse.json()).resolves.toMatchObject({
      ok: false,
      code: "IDENTITY_REVIEW_REQUIRED",
      error: "Your account needs a manual identity review before access can be restored. Please contact Citiviser support.",
    });
    expect(logSpy.mock.calls.flat().join(" ")).not.toContain(claims.uid);
    logSpy.mockRestore();
  });

  it("maps profile synchronization outages to retryable 503 responses without leaking details", async () => {
    mocks.ensureUserRow.mockRejectedValue(new Error("private profile value must not leak"));
    const logSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await requireApiAuth(new Request("https://citiviser.test/api/private"));
    expect(response).toBeInstanceOf(Response);
    const apiResponse = response as Response;
    expect(apiResponse.status).toBe(503);
    expect(apiResponse.headers.get("Retry-After")).toBe("30");
    expect(apiResponse.headers.get("Cache-Control")).toBe("no-store");

    const body = await apiResponse.json();
    expect(body).toMatchObject({
      ok: false,
      code: "PROFILE_SYNC_UNAVAILABLE",
      error: "Account setup is temporarily unavailable. Please try again.",
    });
    expect(JSON.stringify(body)).not.toContain("private profile value");
    expect(logSpy.mock.calls.flat().join(" ")).not.toContain("private profile value");
    logSpy.mockRestore();
  });

  it("keeps invalid sessions as 401 responses", async () => {
    mocks.getServerClaims.mockResolvedValue(null);

    const response = await requireApiAuth(new Request("https://citiviser.test/api/private"));
    expect(response).toBeInstanceOf(Response);
    expect((response as Response).status).toBe(401);
  });

  it("derives host/admin privileges only from the verified app_metadata role", async () => {
    mocks.getServerClaims.mockResolvedValue({
      ...claims,
      app_metadata: { role: "host" },
      user_metadata: { ...claims.user_metadata, role: "admin", isAdmin: true },
    });

    await expect(requireAuth()).resolves.toMatchObject({
      isHost: true,
      isAdmin: false,
      role: "host",
    });
  });

  it("uses the explicit bootstrap-admin policy only when it approves the verified email", async () => {
    mocks.isBootstrapAdmin.mockReturnValue(true);

    await expect(requireAuth()).resolves.toMatchObject({
      isAdmin: true,
      isHost: true,
      role: "admin",
    });
    expect(mocks.ensureUserRow).toHaveBeenCalledWith(expect.objectContaining({
      uid: claims.sub,
      role: "admin",
      isAdmin: true,
      isHost: true,
    }));
  });
});
