import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", async () => {
  const actual = await vi.importActual<typeof import("./auth")>("./auth");
  return {
    ...actual,
    requireAdmin: mocks.requireAdmin,
  };
});

import {
  authorizeAdmin,
  evaluateAdminMfaPolicy,
  isCrossOriginRequest,
} from "./adminAuthorization";

const adminCaller = {
  uid: "admin-1",
  email: "admin@example.test",
  emailVerified: true,
  isAdmin: true,
  isHost: true,
  role: "admin",
  assuranceLevel: "aal1" as const,
  amr: ["password"],
  mfaEnrolled: false,
};

describe("admin MFA policy", () => {
  it("never enforces MFA for read or moderate actions", () => {
    for (const risk of ["read", "moderate"] as const) {
      expect(
        evaluateAdminMfaPolicy({
          risk,
          assuranceLevel: "aal1",
          mfaEnrolled: true,
          requireMfaEnv: "true",
        }),
      ).toEqual({ enforced: false, satisfied: true });
    }
  });

  it("enforces AAL2 for high-risk actions when the account has MFA enrolled", () => {
    expect(
      evaluateAdminMfaPolicy({
        risk: "high",
        assuranceLevel: "aal1",
        mfaEnrolled: true,
        requireMfaEnv: undefined,
      }),
    ).toEqual({ enforced: true, satisfied: false });
    expect(
      evaluateAdminMfaPolicy({
        risk: "high",
        assuranceLevel: "aal2",
        mfaEnrolled: true,
        requireMfaEnv: undefined,
      }),
    ).toEqual({ enforced: true, satisfied: true });
  });

  it("enforces AAL2 when ADMIN_REQUIRE_MFA=true even without enrolment", () => {
    expect(
      evaluateAdminMfaPolicy({
        risk: "high",
        assuranceLevel: "aal1",
        mfaEnrolled: false,
        requireMfaEnv: "true",
      }),
    ).toEqual({ enforced: true, satisfied: false });
  });

  it("does not lock out an account with no MFA when enforcement is off", () => {
    expect(
      evaluateAdminMfaPolicy({
        risk: "high",
        assuranceLevel: "aal1",
        mfaEnrolled: false,
        requireMfaEnv: "false",
      }),
    ).toEqual({ enforced: false, satisfied: true });
  });
});

describe("authorizeAdmin", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects a caller that requireAdmin rejects", async () => {
    mocks.requireAdmin.mockRejectedValue(new Error("Admin access required"));
    await expect(authorizeAdmin({ risk: "high" })).rejects.toThrow(/admin access required/i);
  });

  it("denies a high-risk action for an AAL1 session with MFA enrolled", async () => {
    mocks.requireAdmin.mockResolvedValue({ ...adminCaller, mfaEnrolled: true });
    await expect(authorizeAdmin({ risk: "high" })).rejects.toMatchObject({
      code: "MFA_REQUIRED",
    });
  });

  it("allows high-risk for an AAL1 session with no MFA enrolled and records the gap", async () => {
    mocks.requireAdmin.mockResolvedValue({ ...adminCaller });
    const result = await authorizeAdmin({ risk: "high" });
    expect(result.mfaEnforced).toBe(false);
    expect(result.assuranceLevel).toBe("aal1");
    expect(result.caller.uid).toBe("admin-1");
  });

  it("allows high-risk for an AAL2 session", async () => {
    mocks.requireAdmin.mockResolvedValue({
      ...adminCaller,
      assuranceLevel: "aal2",
      amr: ["password", "totp"],
      mfaEnrolled: true,
    });
    const result = await authorizeAdmin({ risk: "high" });
    expect(result.mfaEnforced).toBe(true);
    expect(result.assuranceLevel).toBe("aal2");
  });
});

describe("cross-origin guard", () => {
  it("allows a same-origin request", () => {
    const request = new Request("https://citiviser.test/api/admin/leads", {
      method: "PATCH",
      headers: { origin: "https://citiviser.test" },
    });
    expect(isCrossOriginRequest(request)).toBe(false);
  });

  it("allows a request without an Origin header", () => {
    const request = new Request("https://citiviser.test/api/admin/leads", { method: "PATCH" });
    expect(isCrossOriginRequest(request)).toBe(false);
  });

  it("rejects a different Origin", () => {
    const request = new Request("https://citiviser.test/api/admin/leads", {
      method: "PATCH",
      headers: { origin: "https://evil.example" },
    });
    expect(isCrossOriginRequest(request)).toBe(true);
  });

  it("rejects Sec-Fetch-Site: cross-site", () => {
    const request = new Request("https://citiviser.test/api/admin/leads", {
      method: "PATCH",
      headers: { "sec-fetch-site": "cross-site" },
    });
    expect(isCrossOriginRequest(request)).toBe(true);
  });

  it("rejects an unparseable Origin", () => {
    const request = new Request("https://citiviser.test/api/admin/leads", {
      method: "PATCH",
      headers: { origin: "not a url" },
    });
    expect(isCrossOriginRequest(request)).toBe(true);
  });
});
