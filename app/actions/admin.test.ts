import { describe, it, expect, vi, beforeEach } from "vitest";

// The authorization contract (lib/adminAuthorization) and the mandatory audit
// writer are treated as a trusted boundary here and tested separately in
// lib/adminAuthorization.test.ts and lib/auth.test.ts. These tests focus on
// what admin.ts owns: role changes, audit intent/outcome, compensation,
// self-lockout prevention, break-glass protection and zero unauthorized
// writes.

const mocks = vi.hoisted(() => {
  class AuthError extends Error {
    code: string;
    constructor(message: string, code: string) {
      super(message);
      this.name = "AuthError";
      this.code = code;
    }
  }
  return {
    AuthError,
    authorizeAdmin: vi.fn(),
    auditMandatory: vi.fn(),
    dbAtomic: vi.fn(),
    getDb: vi.fn(),
  };
});

vi.mock("@/lib/auth", () => ({ AuthError: mocks.AuthError }));
vi.mock("@/lib/adminAuthorization", () => ({ authorizeAdmin: mocks.authorizeAdmin }));
vi.mock("@/lib/audit", () => ({ auditMandatory: mocks.auditMandatory, auditTx: vi.fn() }));
vi.mock("@/db/client", () => ({
  dbAtomic: (...args: any[]) => mocks.dbAtomic(...args),
  getDb: (...args: any[]) => mocks.getDb(...args),
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-real-ip": "192.0.2.1", "user-agent": "admin reset test" }),
}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

interface MockUserRecord {
  id: string;
  email: string | null;
  app_metadata: Record<string, any>;
}

let users: Record<string, MockUserRecord>;
const updateUserCalls: Array<{ userId: string; attrs: any }> = [];
let failUpdateUserById = false;

vi.mock("@/lib/supabase/server", () => ({
  // Service-role Supabase client mock — the real one requires
  // SUPABASE_SERVICE_ROLE_KEY and network access.
  getSupabaseServer: () => ({
    auth: {
      admin: {
        listUsers: async ({ page }: { page: number }) => {
          const all = Object.values(users);
          const perPage = 200;
          const start = (page - 1) * perPage;
          return { data: { users: all.slice(start, start + perPage) }, error: null };
        },
        getUserById: async (userId: string) => {
          const u = users[userId];
          return u
            ? { data: { user: { app_metadata: u.app_metadata } }, error: null }
            : { data: null, error: { message: "not found" } };
        },
        updateUserById: async (userId: string, attrs: any) => {
          updateUserCalls.push({ userId, attrs });
          if (failUpdateUserById) return { data: null, error: { message: "auth unavailable" } };
          if (users[userId] && attrs.app_metadata) {
            users[userId].app_metadata = attrs.app_metadata;
          }
          return { data: {}, error: null };
        },
      },
    },
  }),
}));

const { setAdminClaim, removeAdminClaim, checkAdminStatus, adminResetVenueClaim } = await import("./admin");

function fd(fields: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  return f;
}

const caller = {
  uid: "admin-1",
  email: "admin@example.com",
  emailVerified: true,
  isAdmin: true,
  isHost: true,
  role: "admin",
  assuranceLevel: "aal1" as const,
  amr: ["password"],
  mfaEnrolled: false,
};

function authorizeAs(riskDefault: string = "high") {
  mocks.authorizeAdmin.mockImplementation(async ({ risk }: { risk?: string } = {}) => ({
    caller,
    risk: risk ?? riskDefault,
    assuranceLevel: caller.assuranceLevel,
    mfaEnforced: false,
  }));
}

beforeEach(() => {
  users = {
    host1: { id: "host1", email: "host@example.com", app_metadata: { someOtherClaim: true } },
    admin1: { id: "admin1", email: "admin@example.com", app_metadata: { role: "admin" } },
  };
  updateUserCalls.length = 0;
  failUpdateUserById = false;
  mocks.authorizeAdmin.mockReset();
  mocks.auditMandatory.mockReset();
  mocks.auditMandatory.mockResolvedValue(undefined);
  mocks.dbAtomic.mockReset();
  mocks.getDb.mockReset();
  mocks.getDb.mockReturnValue({
    update: () => ({ set: () => ({ where: async () => undefined }) }),
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }),
    insert: () => ({ values: async () => undefined }),
  });
  authorizeAs();
});

describe("setAdminClaim", () => {
  it("performs no write when the caller is not authorized", async () => {
    mocks.authorizeAdmin.mockRejectedValue(new mocks.AuthError("Admin access required", "FORBIDDEN"));
    const res = await setAdminClaim(fd({ targetEmail: "host@example.com", reason: "Promote ops lead" }));
    expect(res.success).toBe(false);
    expect(updateUserCalls).toHaveLength(0);
  });

  it("denies a high-risk role grant when MFA is not satisfied", async () => {
    mocks.authorizeAdmin.mockRejectedValue(
      new mocks.AuthError("Multi-factor authentication is required for this action.", "MFA_REQUIRED"),
    );
    const res = await setAdminClaim(fd({ targetEmail: "host@example.com", reason: "Promote ops lead" }));
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/multi-factor/i);
    expect(updateUserCalls).toHaveLength(0);
  });

  it("rejects an invalid email format before calling Supabase", async () => {
    const result = await setAdminClaim(fd({ targetEmail: "not-an-email", reason: "Promote ops lead" }));
    expect(result.success).toBe(false);
    expect(updateUserCalls).toHaveLength(0);
  });

  it("requires a reason for every high-risk role change", async () => {
    const result = await setAdminClaim(fd({ targetEmail: "host@example.com" }));
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/reason/i);
    expect(updateUserCalls).toHaveLength(0);
  });

  it("ignores forged role fields from the client", async () => {
    const result = await setAdminClaim(
      fd({
        targetEmail: "host@example.com",
        reason: "Promote ops lead",
        role: "admin",
        isAdmin: "true",
        app_metadata: '{"role":"admin"}',
      }),
    );
    expect(result.success).toBe(true);
    // Only the target's role changes; the forged fields never become authority.
    const call = updateUserCalls.find((c) => c.userId === "host1");
    expect(call!.attrs.app_metadata.role).toBe("admin");
  });

  it("returns a clear error when no account exists for the target email", async () => {
    const result = await setAdminClaim(fd({ targetEmail: "nobody@example.com", reason: "Promote ops lead" }));
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/no account found/i);
    expect(updateUserCalls).toHaveLength(0);
  });

  it("sets role=admin, preserves unrelated metadata and writes intent + outcome audit rows", async () => {
    const result = await setAdminClaim(fd({ targetEmail: "host@example.com", reason: "Promote ops lead" }));
    expect(result.success).toBe(true);

    const call = updateUserCalls.find((c) => c.userId === "host1");
    expect(call).toBeDefined();
    expect(call!.attrs.app_metadata.role).toBe("admin");
    expect(call!.attrs.app_metadata.someOtherClaim).toBe(true);

    const actions = mocks.auditMandatory.mock.calls.map((c) => c[0].action);
    expect(actions).toEqual(["admin.role.grant.requested", "admin.role.grant"]);
    const outcome = mocks.auditMandatory.mock.calls[1][0];
    expect(outcome).toMatchObject({
      actor: { uid: "admin-1" },
      target: { type: "user", id: "host1" },
      ip: "192.0.2.1",
      metadata: expect.objectContaining({
        reason: "Promote ops lead",
        previousRole: null,
        resultingRole: "admin",
        outcome: "applied",
      }),
    });
    // The target email never appears in the audit row.
    expect(JSON.stringify(outcome)).not.toContain("host@example.com");
  });

  it("does not mutate when the mandatory intent audit cannot be written", async () => {
    mocks.auditMandatory.mockRejectedValueOnce(new Error("audit storage unavailable"));
    const result = await setAdminClaim(fd({ targetEmail: "host@example.com", reason: "Promote ops lead" }));
    expect(result.success).toBe(false);
    expect(updateUserCalls).toHaveLength(0);
    expect(users.host1.app_metadata.role).toBeUndefined();
  });

  it("reverts the Auth change when the outcome audit cannot be written", async () => {
    mocks.auditMandatory
      .mockResolvedValueOnce(undefined) // requested
      .mockRejectedValueOnce(new Error("audit storage down")) // applied
      .mockResolvedValueOnce(undefined); // failed row
    const result = await setAdminClaim(fd({ targetEmail: "host@example.com", reason: "Promote ops lead" }));
    expect(result.success).toBe(false);
    expect(users.host1.app_metadata.role).toBeUndefined();
    expect(mocks.auditMandatory.mock.calls.map((c) => c[0].action)).toContain("admin.role.grant.failed");
    expect(mocks.auditMandatory.mock.calls.at(-1)?.[0].metadata).toMatchObject({
      outcome: "failed",
      compensated: true,
    });
  });

  it("does nothing when the target already has the role (concurrent revoke race)", async () => {
    users.host1.app_metadata = { role: "host" };
    const result = await setAdminClaim(
      fd({ targetEmail: "host@example.com", reason: "Promote to host then admin" }),
    );
    // host -> admin is still a real change.
    expect(result.success).toBe(true);
    expect(updateUserCalls.filter((c) => c.userId === "host1")).toHaveLength(1);

    updateUserCalls.length = 0;
    mocks.auditMandatory.mockClear();
    const again = await setAdminClaim(fd({ targetEmail: "host@example.com", reason: "Idempotent retry" }));
    expect(again.success).toBe(true);
    expect(updateUserCalls).toHaveLength(0);
    expect(mocks.auditMandatory).not.toHaveBeenCalled();
  });
});

describe("removeAdminClaim", () => {
  it("performs no write when the caller is not authorized", async () => {
    mocks.authorizeAdmin.mockRejectedValue(new mocks.AuthError("Admin access required", "FORBIDDEN"));
    const res = await removeAdminClaim(fd({ targetEmail: "admin@example.com", reason: "Security review" }));
    expect(res.success).toBe(false);
    expect(updateUserCalls).toHaveLength(0);
  });

  // The self-lockout safeguard: without this, an admin could accidentally
  // revoke their own access with no other admin account able to undo it.
  it("rejects a caller attempting to revoke their own admin access", async () => {
    const result = await removeAdminClaim(fd({ targetEmail: "admin@example.com", reason: "Security review" }));
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/cannot revoke your own/i);
    expect(updateUserCalls).toHaveLength(0);
  });

  it("removes only the role key, preserves other metadata and audits the change", async () => {
    users.admin2 = {
      id: "admin2",
      email: "admin2@example.com",
      app_metadata: { role: "admin", someOtherClaim: "keep-me" },
    };
    const result = await removeAdminClaim(fd({ targetEmail: "admin2@example.com", reason: "Security review" }));
    expect(result.success).toBe(true);

    const call = updateUserCalls.find((c) => c.userId === "admin2");
    expect(call).toBeDefined();
    expect(call!.attrs.app_metadata.role).toBeUndefined();
    expect(call!.attrs.app_metadata.someOtherClaim).toBe("keep-me");
    expect(mocks.auditMandatory.mock.calls.map((c) => c[0].action)).toEqual([
      "admin.role.revoke.requested",
      "admin.role.revoke",
    ]);
  });

  it("refuses to demote the bootstrap ADMIN_EMAIL break-glass account", async () => {
    process.env.ADMIN_EMAIL = "admin1@example.com";
    const result = await removeAdminClaim(fd({ targetEmail: "admin1@example.com", reason: "Security review" }));
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/break-glass/i);
    expect(updateUserCalls).toHaveLength(0);
    delete process.env.ADMIN_EMAIL;
  });

  it("returns a clear error when no account exists for the target email", async () => {
    const result = await removeAdminClaim(fd({ targetEmail: "nobody@example.com", reason: "Security review" }));
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/no account found/i);
    expect(updateUserCalls).toHaveLength(0);
  });
});

describe("checkAdminStatus", () => {
  it("returns no data when the caller is not authorized", async () => {
    mocks.authorizeAdmin.mockRejectedValue(new mocks.AuthError("Admin access required", "FORBIDDEN"));
    const res = await checkAdminStatus(fd({ targetEmail: "admin@example.com" }));
    expect(res.success).toBe(false);
    expect(res.data).toBeUndefined();
  });

  it("correctly reports true for a user with the admin role", async () => {
    const result = await checkAdminStatus(fd({ targetEmail: "admin@example.com" }));
    expect(result.success).toBe(true);
    expect(result.data?.isAdmin).toBe(true);
  });

  it("correctly reports false for a user without the admin role", async () => {
    const result = await checkAdminStatus(fd({ targetEmail: "host@example.com" }));
    expect(result.success).toBe(true);
    expect(result.data?.isAdmin).toBe(false);
  });
});

function resetClaimQuery(rows: unknown[]) {
  const builder: any = {};
  Object.assign(builder, {
    from: vi.fn().mockReturnValue(builder),
    where: vi.fn().mockReturnValue(builder),
    limit: vi.fn().mockReturnValue(builder),
    for: vi.fn().mockReturnValue(builder),
    then: (resolve: any, reject: any) => Promise.resolve(rows).then(resolve, reject),
  });
  return builder;
}

function setupResetClaimTransaction(venue: Record<string, unknown>) {
  const selectRows = [[venue], [], []];
  let selectIndex = 0;
  const tx = {
    select: vi.fn(() => resetClaimQuery(selectRows[selectIndex++] ?? [])),
    update: vi.fn(() => ({
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue([]),
      }),
    })),
    insert: vi.fn(() => ({
      values: vi.fn().mockResolvedValue(undefined),
    })),
  };
  mocks.dbAtomic.mockImplementation(async (callback: (tx: any) => Promise<unknown>) => callback(tx));
  return tx;
}

describe("adminResetVenueClaim", () => {
  const baseVenue = {
    id: "venue-123",
    ownerUid: "host1",
    status: "pending",
    deletedAt: null,
  };

  beforeEach(() => {
    authorizeAs("high");
  });

  it("performs no write for a caller without high-risk authorization", async () => {
    mocks.authorizeAdmin.mockRejectedValue(
      new mocks.AuthError("Multi-factor authentication is required for this action.", "MFA_REQUIRED"),
    );
    const result = await adminResetVenueClaim(
      fd({ venueId: "venue-123", reason: "Correct an ownership claim after review" }),
    );
    expect(result.success).toBe(false);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("refuses to reset a soft-deleted listing and performs no downstream writes", async () => {
    const tx = setupResetClaimTransaction({
      ...baseVenue,
      deletedAt: new Date("2026-10-31T00:00:00.000Z"),
    });

    const result = await adminResetVenueClaim(
      fd({ venueId: "venue-123", reason: "Correct an ownership claim after review" }),
    );

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/deleted listing/i);
    expect(tx.select).toHaveBeenCalledTimes(1);
    expect(tx.update).not.toHaveBeenCalled();
    expect(tx.insert).not.toHaveBeenCalled();
  });

  it("refuses to reset a deleted-status listing even when deletedAt is missing", async () => {
    const tx = setupResetClaimTransaction({ ...baseVenue, status: "deleted" });

    const result = await adminResetVenueClaim(
      fd({ venueId: "venue-123", reason: "Correct an ownership claim after review" }),
    );

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/deleted listing/i);
    expect(tx.select).toHaveBeenCalledTimes(1);
    expect(tx.update).not.toHaveBeenCalled();
    expect(tx.insert).not.toHaveBeenCalled();
  });
});
