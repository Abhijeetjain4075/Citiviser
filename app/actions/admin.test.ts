import { describe, it, expect, vi, beforeEach } from "vitest";

// ─────────────────────────────────────────────────────────────────────────
// requireAdmin() is treated as a trusted boundary here, not re-tested --
// its own correctness (cookie/token verification) is a separate concern
// from admin.ts's business logic. Each test configures it to either
// resolve (simulating a genuinely authorized caller) or reject (simulating
// an unauthorized one), so these tests focus on what's unique to admin.ts:
// claim preservation, self-lockout prevention, and error handling.
// ─────────────────────────────────────────────────────────────────────────

const mockRequireAdmin = vi.fn();
vi.mock("@/lib/auth", () => ({
  requireAdmin: () => mockRequireAdmin(),
}));

interface MockUserRecord {
  uid: string;
  email: string;
  customClaims?: Record<string, any>;
}

let users: Record<string, MockUserRecord>;
const setCustomClaimsCalls: Array<{ uid: string; claims: any }> = [];

vi.mock("@/lib/firebaseAdmin", () => ({
  // Lazy accessor API (getAdminAuth) — the old eager `adminAuth` export
  // crashed module evaluation when Firebase credentials were absent,
  // which took down builds and unrelated routes. Tests return a mock
  // Auth handle exactly as the real lazy accessor would.
  getAdminAuth: () => ({
    getUserByEmail: async (email: string) => {
      const found = Object.values(users).find(u => u.email === email);
      if (!found) throw new Error("There is no user record corresponding to the provided identifier.");
      return found;
    },
    setCustomUserClaims: async (uid: string, claims: any) => {
      setCustomClaimsCalls.push({ uid, claims });
      if (users[uid]) users[uid].customClaims = claims;
    },
  }),
}));

const { setAdminClaim, removeAdminClaim, checkAdminStatus } = await import("./admin");

function fd(fields: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  return f;
}

beforeEach(() => {
  users = {
    host1: { uid: "host1", email: "host@example.com", customClaims: { someOtherClaim: true } },
    admin1: { uid: "admin1", email: "admin@example.com", customClaims: { admin: true } },
  };
  setCustomClaimsCalls.length = 0;
  mockRequireAdmin.mockReset();
});

describe("setAdminClaim", () => {
  it("propagates rejection when the caller is not authorized (requireAdmin's own boundary)", async () => {
    mockRequireAdmin.mockRejectedValue(new Error("Unauthorised: Admin access required."));
    await expect(setAdminClaim(fd({ targetEmail: "host@example.com" }))).rejects.toThrow(/unauthor/i);
    // Critically: no claim should have been touched if the caller was rejected
    expect(setCustomClaimsCalls).toHaveLength(0);
  });

  it("rejects an invalid email format before calling Firebase at all", async () => {
    mockRequireAdmin.mockResolvedValue({ email: "admin@example.com" });
    const result = await setAdminClaim(fd({ targetEmail: "not-an-email" }));
    expect(result.success).toBe(false);
    expect(setCustomClaimsCalls).toHaveLength(0);
  });

  it("returns a clear, actionable error when no account exists for the target email", async () => {
    mockRequireAdmin.mockResolvedValue({ email: "admin@example.com" });
    const result = await setAdminClaim(fd({ targetEmail: "nobody@example.com" }));
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/no account found/i);
  });

  it("preserves existing custom claims rather than overwriting them when granting admin", async () => {
    mockRequireAdmin.mockResolvedValue({ email: "admin@example.com" });
    const result = await setAdminClaim(fd({ targetEmail: "host@example.com" }));
    expect(result.success).toBe(true);

    const call = setCustomClaimsCalls.find(c => c.uid === "host1");
    expect(call).toBeDefined();
    expect(call!.claims.admin).toBe(true);
    expect(call!.claims.someOtherClaim).toBe(true); // pre-existing claim preserved, not clobbered
  });
});

describe("removeAdminClaim", () => {
  it("propagates rejection when the caller is not authorized", async () => {
    mockRequireAdmin.mockRejectedValue(new Error("Unauthorised: Admin access required."));
    await expect(removeAdminClaim(fd({ targetEmail: "admin@example.com" }))).rejects.toThrow();
    expect(setCustomClaimsCalls).toHaveLength(0);
  });

  // The self-lockout safeguard: without this, an admin could accidentally
  // revoke their own access with no other admin account able to undo it.
  it("rejects a caller attempting to revoke their own admin access", async () => {
    mockRequireAdmin.mockResolvedValue({ email: "admin@example.com" });
    const result = await removeAdminClaim(fd({ targetEmail: "admin@example.com" }));
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/cannot revoke your own/i);
    expect(setCustomClaimsCalls).toHaveLength(0);
  });

  it("removes only the admin claim, preserving every other existing claim", async () => {
    users.admin2 = { uid: "admin2", email: "admin2@example.com", customClaims: { admin: true, someOtherClaim: "keep-me" } };
    mockRequireAdmin.mockResolvedValue({ email: "admin@example.com" }); // different admin doing the revoking
    const result = await removeAdminClaim(fd({ targetEmail: "admin2@example.com" }));
    expect(result.success).toBe(true);

    const call = setCustomClaimsCalls.find(c => c.uid === "admin2");
    expect(call).toBeDefined();
    expect(call!.claims.admin).toBeUndefined();
    expect(call!.claims.someOtherClaim).toBe("keep-me");
  });

  it("returns a clear error when no account exists for the target email", async () => {
    mockRequireAdmin.mockResolvedValue({ email: "admin@example.com" });
    const result = await removeAdminClaim(fd({ targetEmail: "nobody@example.com" }));
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/no account found/i);
  });
});

describe("checkAdminStatus", () => {
  it("propagates rejection when the caller is not authorized", async () => {
    mockRequireAdmin.mockRejectedValue(new Error("Unauthorised: Admin access required."));
    await expect(checkAdminStatus(fd({ targetEmail: "admin@example.com" }))).rejects.toThrow();
  });

  it("correctly reports true for a user with the admin claim set", async () => {
    mockRequireAdmin.mockResolvedValue({ email: "admin@example.com" });
    const result = await checkAdminStatus(fd({ targetEmail: "admin@example.com" }));
    expect(result.success).toBe(true);
    expect(result.data?.isAdmin).toBe(true);
  });

  it("correctly reports false for a user without the admin claim", async () => {
    mockRequireAdmin.mockResolvedValue({ email: "admin@example.com" });
    const result = await checkAdminStatus(fd({ targetEmail: "host@example.com" }));
    expect(result.success).toBe(true);
    expect(result.data?.isAdmin).toBe(false);
  });
});
