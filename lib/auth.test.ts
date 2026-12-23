import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  ensureUserRow: vi.fn(),
  getServerClaims: vi.fn(),
  getServerUser: vi.fn(),
  isBootstrapAdmin: vi.fn(),
  getBootstrapAdminEmail: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/mirror", () => ({
  ensureUserRow: mocks.ensureUserRow,
}));
vi.mock("@/lib/supabase/server", () => ({
  getServerClaims: mocks.getServerClaims,
  getServerUser: mocks.getServerUser,
}));
vi.mock("@/lib/authCookies", () => ({
  isBootstrapAdmin: mocks.isBootstrapAdmin,
  getBootstrapAdminEmail: mocks.getBootstrapAdminEmail,
}));

import { AuthError, requireAdmin, requireApiAuth, requireAuth } from "./auth";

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
    mocks.getServerUser.mockResolvedValue({
      id: claims.sub,
      email: claims.email,
      email_confirmed_at: "2026-01-01T00:00:00.000Z",
      confirmed_at: "2026-01-01T00:00:00.000Z",
      app_metadata: {},
      factors: [],
    });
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
    mocks.getServerUser.mockResolvedValue({
      id: claims.sub,
      email: claims.email,
      email_confirmed_at: "2026-01-01T00:00:00.000Z",
      confirmed_at: "2026-01-01T00:00:00.000Z",
      app_metadata: { role: "host" },
      factors: [],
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

  it("accepts an admin role from the live Auth record", async () => {
    mocks.getServerClaims.mockResolvedValue({
      ...claims,
      app_metadata: { role: "admin" },
    });
    mocks.getServerUser.mockResolvedValue({
      id: claims.sub,
      email: claims.email,
      email_confirmed_at: "2026-01-01T00:00:00.000Z",
      confirmed_at: "2026-01-01T00:00:00.000Z",
      app_metadata: { role: "admin" },
      factors: [],
    });
    await expect(requireAdmin()).resolves.toMatchObject({ isAdmin: true, role: "admin" });
  });

  it("ignores a stale admin claim after the live role was revoked", async () => {
    mocks.getServerClaims.mockResolvedValue({
      ...claims,
      app_metadata: { role: "admin" },
    });
    mocks.getServerUser.mockResolvedValue({
      id: claims.sub,
      email: claims.email,
      email_confirmed_at: "2026-01-01T00:00:00.000Z",
      confirmed_at: "2026-01-01T00:00:00.000Z",
      app_metadata: { provider: "google" },
      factors: [],
    });
    await expect(requireAdmin()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("treats a malformed role value as no role", async () => {
    for (const role of ["ADMIN", "administrator", 1, ["admin"], { role: "admin" }] as unknown[]) {
      mocks.getServerClaims.mockResolvedValue({ ...claims, app_metadata: { role } });
      mocks.getServerUser.mockResolvedValue({
        id: claims.sub,
        email: claims.email,
        email_confirmed_at: "2026-01-01T00:00:00.000Z",
        confirmed_at: "2026-01-01T00:00:00.000Z",
        app_metadata: { role },
        factors: [],
      });
      await expect(requireAdmin()).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  });

  it("requires AAL2 only when the caller asks for it", async () => {
    mocks.getServerUser.mockResolvedValue({
      id: claims.sub,
      email: claims.email,
      email_confirmed_at: "2026-01-01T00:00:00.000Z",
      confirmed_at: "2026-01-01T00:00:00.000Z",
      app_metadata: { role: "admin" },
      factors: [{ id: "f1", status: "verified" }],
    });
    mocks.getServerClaims.mockResolvedValue({
      ...claims,
      aal: "aal1",
      amr: [{ method: "password" }],
      app_metadata: { role: "admin" },
    });

    await expect(requireAdmin()).resolves.toMatchObject({
      assuranceLevel: "aal1",
      amr: ["password"],
      mfaEnrolled: true,
    });
    await expect(requireAdmin({ minAssurance: "aal2" })).rejects.toMatchObject({ code: "MFA_REQUIRED" });

    mocks.getServerClaims.mockResolvedValue({
      ...claims,
      aal: "aal2",
      amr: [{ method: "password" }, { method: "totp" }],
      app_metadata: { role: "admin" },
    });
    await expect(requireAdmin({ minAssurance: "aal2" })).resolves.toMatchObject({
      assuranceLevel: "aal2",
      amr: ["password", "totp"],
    });
  });

  it("fails closed when the profile is deleted during the request", async () => {
    mocks.ensureUserRow.mockRejectedValue(new Error("profile row missing"));
    await expect(requireAdmin()).rejects.toMatchObject({ code: "PROFILE_SYNC_UNAVAILABLE" });
  });

  it("rejects an ordinary verified customer from requireAdmin", async () => {
    await expect(requireAdmin()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("rejects a user_metadata role or isAdmin flag", async () => {
    mocks.getServerClaims.mockResolvedValue({
      ...claims,
      user_metadata: { ...claims.user_metadata, role: "admin", isAdmin: true },
    });
    await expect(requireAdmin()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("rejects an unverified bootstrap email", async () => {
    mocks.getServerClaims.mockResolvedValue({ ...claims, email_verified: false });
    mocks.getServerUser.mockResolvedValue({
      id: claims.sub,
      email: claims.email,
      email_confirmed_at: null,
      confirmed_at: null,
    });
    mocks.isBootstrapAdmin.mockReturnValue(false);
    await expect(requireAdmin()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("does not grant bootstrap admin access to an unverified email claim", async () => {
    mocks.getServerClaims.mockResolvedValue({
      ...claims,
      email_verified: true,
      app_metadata: {},
      user_metadata: { ...claims.user_metadata, email_verified: true },
    });
    mocks.getServerUser.mockResolvedValue({
      id: claims.sub,
      email: claims.email,
      email_confirmed_at: null,
      confirmed_at: null,
    });
    mocks.isBootstrapAdmin.mockReturnValue(true);
    await expect(requireAdmin()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("does not trust user_metadata.email_verified when the Auth user is unverified", async () => {
    mocks.getServerClaims.mockResolvedValue({
      ...claims,
      app_metadata: {},
      user_metadata: { ...claims.user_metadata, email_verified: true },
    });
    mocks.getServerUser.mockResolvedValue({
      id: claims.sub,
      email: claims.email,
      email_confirmed_at: null,
      confirmed_at: null,
    });
    mocks.isBootstrapAdmin.mockReturnValue(true);
    await expect(requireAdmin()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("rejects a missing or invalid session before any profile write", async () => {
    mocks.getServerClaims.mockResolvedValue(null);
    await expect(requireAdmin()).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    expect(mocks.ensureUserRow).not.toHaveBeenCalled();
  });

  it("fails closed for an admin when the profile mirror fails", async () => {
    mocks.isBootstrapAdmin.mockReturnValue(true);
    mocks.ensureUserRow.mockRejectedValue(Object.assign(new Error("db down"), { code: "57P01" }));
    await expect(requireAdmin()).rejects.toMatchObject({ code: "PROFILE_SYNC_UNAVAILABLE" });
  });

  it("uses a typed AuthError for unauthorized callers", async () => {
    await expect(requireAdmin()).rejects.toBeInstanceOf(AuthError);
  });
});
