import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  ensureUserRow: vi.fn(),
  getServerClaims: vi.fn(),
  getServerUser: vi.fn(),
  isBootstrapAdmin: vi.fn(),
  getBootstrapAdminEmail: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/mirror", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/supabase/mirror")>();
  return {
    ...actual,
    ensureUserRow: mocks.ensureUserRow,
  };
});
vi.mock("@/lib/supabase/server", () => ({
  getServerClaims: mocks.getServerClaims,
  getServerUser: mocks.getServerUser,
}));
vi.mock("@/lib/authCookies", () => ({
  isBootstrapAdmin: mocks.isBootstrapAdmin,
  getBootstrapAdminEmail: mocks.getBootstrapAdminEmail,
}));

import { AuthError, requireAdmin, requireApiAuth, requireAuth } from "./auth";
import {
  AccountDeletedError,
  IdentityMappingConflictError,
} from "@/lib/supabase/mirror";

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

  it("uses the authoritative Auth email, not a stale JWT email", async () => {
    mocks.getServerClaims.mockResolvedValue({ ...claims, email: "old@example.test" });
    mocks.getServerUser.mockResolvedValue({
      id: claims.sub,
      email: "new@example.test",
      email_confirmed_at: "2026-01-01T00:00:00.000Z",
      confirmed_at: "2026-01-01T00:00:00.000Z",
    });

    const caller = await requireAuth();
    expect(caller.email).toBe("new@example.test");
    expect(mocks.ensureUserRow).toHaveBeenCalledWith(expect.objectContaining({
      email: "new@example.test",
    }));
  });

  it("drops email verification when the Auth record no longer confirms the email", async () => {
    mocks.getServerUser.mockResolvedValue({
      id: claims.sub,
      email: claims.email,
      email_confirmed_at: null,
      confirmed_at: null,
    });

    const caller = await requireAuth();
    expect(caller.emailVerified).toBe(false);
    expect(mocks.ensureUserRow).toHaveBeenCalledWith(expect.objectContaining({
      emailVerified: false,
    }));
  });

  it("returns a non-retryable manual-review error for an ambiguous identity mapping", async () => {
    mocks.ensureUserRow.mockRejectedValue(new IdentityMappingConflictError("ambiguous_uid"));
    const logSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(requireAuth()).rejects.toMatchObject({
      name: "AuthError",
      code: "IDENTITY_REVIEW_REQUIRED",
    });
    expect(logSpy.mock.calls.flat().join(" ")).not.toContain(claims.sub);
    logSpy.mockRestore();
  });

  it("maps an identity conflict to a 409, not a retryable 503", async () => {
    mocks.ensureUserRow.mockRejectedValue(new IdentityMappingConflictError("canonical_mismatch"));
    const logSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await requireApiAuth(new Request("https://citiviser.test/api/private"));
    const apiResponse = response as Response;
    expect(apiResponse.status).toBe(409);
    expect(apiResponse.headers.get("Retry-After")).toBeNull();
    await expect(apiResponse.json()).resolves.toMatchObject({
      ok: false,
      code: "IDENTITY_REVIEW_REQUIRED",
    });
    logSpy.mockRestore();
  });

  it("denies a deleted account with 403 and never returns a caller", async () => {
    mocks.ensureUserRow.mockRejectedValue(new AccountDeletedError());
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const response = await requireApiAuth(new Request("https://citiviser.test/api/private"));
    const apiResponse = response as Response;
    expect(apiResponse.status).toBe(403);
    await expect(apiResponse.json()).resolves.toMatchObject({
      ok: false,
      code: "ACCOUNT_DELETED",
    });
    await expect(requireAuth()).rejects.toMatchObject({ code: "ACCOUNT_DELETED" });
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

  it("accepts a verified app_metadata admin claim", async () => {
    mocks.getServerClaims.mockResolvedValue({
      ...claims,
      app_metadata: { role: "admin" },
    });
    await expect(requireAdmin()).resolves.toMatchObject({ isAdmin: true, role: "admin" });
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
