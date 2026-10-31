import { describe, it, expect, vi, beforeEach } from "vitest";

// ─────────────────────────────────────────────────────────────────────────
// requireAdmin() is treated as a trusted boundary here, not re-tested --
// its own correctness (cookie/token verification) is a separate concern
// from admin.ts's business logic. Each test configures it to either
// resolve (simulating a genuinely authorized caller) or reject (simulating
// an unauthorized one), so these tests focus on what's unique to admin.ts:
// app_metadata role management, self-lockout prevention, break-glass
// protection, and error handling.
// ─────────────────────────────────────────────────────────────────────────

const mockRequireAdmin = vi.fn();
const mockDbReturning = vi.fn();
const mockDbProfileLookup = vi.fn();
const roleRowUpdates: Array<Record<string, unknown>> = [];
vi.mock("@/lib/auth", () => ({
  requireAdmin: () => mockRequireAdmin(),
}));

interface MockUserRecord {
  id: string;
  email: string | null;
  app_metadata: Record<string, any>;
}

let users: Record<string, MockUserRecord>;
const updateUserCalls: Array<{ userId: string; attrs: any }> = [];


vi.mock("@/db/client", () => ({
  dbAtomic: vi.fn(),
  getDb: () => ({
    update: () => ({
      set: (patch: Record<string, unknown>) => ({
        where: () => ({
          returning: async () => {
            roleRowUpdates.push(patch);
            return mockDbReturning(patch);
          },
        }),
      }),
    }),
    select: () => ({
      from: () => ({
        where: () => ({
          limit: () => mockDbProfileLookup(),
        }),
      }),
    }),
  }),
}));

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
          if (users[userId] && attrs.app_metadata) {
            users[userId].app_metadata = attrs.app_metadata;
          }
          return { data: {}, error: null };
        },
      },
    },
  }),
}));

const { setAdminClaim, setHostRole, removeAdminClaim, checkAdminStatus } = await import("./admin");

function fd(fields: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  return f;
}

beforeEach(() => {
  users = {
    host1: { id: "host1", email: "host@example.com", app_metadata: { someOtherClaim: true } },
    admin1: { id: "admin1", email: "admin@example.com", app_metadata: { role: "admin" } },
  };
  updateUserCalls.length = 0;
  roleRowUpdates.length = 0;
  mockDbReturning.mockReset();
  mockDbReturning.mockResolvedValue([{ id: "profile-row" }]);
  mockDbProfileLookup.mockReset();
  mockDbProfileLookup.mockResolvedValue([{ isHost: false }]);
  mockRequireAdmin.mockReset();
});

describe("setAdminClaim", () => {
  it("propagates rejection when the caller is not authorized (requireAdmin's own boundary)", async () => {
    mockRequireAdmin.mockRejectedValue(new Error("Admin access required."));
    const res = await setAdminClaim(fd({ targetEmail: "host@example.com" }));
    expect(res.success).toBe(false);
    // Critically: no metadata should have been touched if the caller was rejected
    expect(updateUserCalls).toHaveLength(0);
  });

  it("rejects an invalid email format before calling Supabase at all", async () => {
    mockRequireAdmin.mockResolvedValue({ email: "admin@example.com" });
    const result = await setAdminClaim(fd({ targetEmail: "not-an-email" }));
    expect(result.success).toBe(false);
    expect(updateUserCalls).toHaveLength(0);
  });

  it("returns a clear, actionable error when no account exists for the target email", async () => {
    mockRequireAdmin.mockResolvedValue({ email: "admin@example.com" });
    const result = await setAdminClaim(fd({ targetEmail: "nobody@example.com" }));
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/no account found/i);
  });

  it("sets role=admin via app_metadata when granting admin", async () => {
    mockRequireAdmin.mockResolvedValue({ email: "admin@example.com" });
    const result = await setAdminClaim(fd({ targetEmail: "host@example.com" }));
    expect(result.success).toBe(true);

    const call = updateUserCalls.find(c => c.userId === "host1");
    expect(call).toBeDefined();
    expect(call!.attrs.app_metadata.role).toBe("admin");
    // pre-existing unrelated metadata preserved, not clobbered
    expect(call!.attrs.app_metadata.someOtherClaim).toBe(true);
  });
});

describe("removeAdminClaim", () => {
  it("propagates rejection when the caller is not authorized", async () => {
    mockRequireAdmin.mockRejectedValue(new Error("Admin access required."));
    const res = await removeAdminClaim(fd({ targetEmail: "admin@example.com" }));
    expect(res.success).toBe(false);
    expect(updateUserCalls).toHaveLength(0);
  });

  // The self-lockout safeguard: without this, an admin could accidentally
  // revoke their own access with no other admin account able to undo it.
  it("rejects a caller attempting to revoke their own admin access", async () => {
    mockRequireAdmin.mockResolvedValue({ email: "admin@example.com" });
    const result = await removeAdminClaim(fd({ targetEmail: "admin@example.com" }));
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/cannot revoke your own/i);
    expect(updateUserCalls).toHaveLength(0);
  });

  it("removes only the role key, preserving every other existing metadata entry", async () => {
    users.admin2 = { id: "admin2", email: "admin2@example.com", app_metadata: { role: "admin", someOtherClaim: "keep-me" } };
    mockRequireAdmin.mockResolvedValue({ email: "admin@example.com" }); // different admin doing the revoking
    const result = await removeAdminClaim(fd({ targetEmail: "admin2@example.com" }));
    expect(result.success).toBe(true);

    const call = updateUserCalls.find(c => c.userId === "admin2");
    expect(call).toBeDefined();
    expect(call!.attrs.app_metadata.role).toBeUndefined();
    expect(call!.attrs.app_metadata.someOtherClaim).toBe("keep-me");
  });

  it("refuses to demote the bootstrap ADMIN_EMAIL break-glass account", async () => {
    process.env.ADMIN_EMAIL = "admin1@example.com";
    mockRequireAdmin.mockResolvedValue({ email: "someoneelse@example.com" });
    const result = await removeAdminClaim(fd({ targetEmail: "admin1@example.com" }));
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/break-glass/i);
    expect(updateUserCalls).toHaveLength(0);
    delete process.env.ADMIN_EMAIL;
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
    mockRequireAdmin.mockRejectedValue(new Error("Admin access required."));
    const res = await checkAdminStatus(fd({ targetEmail: "admin@example.com" }));
    expect(res.success).toBe(false);
  });

  it("correctly reports true for a user with the admin role", async () => {
    mockRequireAdmin.mockResolvedValue({ email: "admin@example.com" });
    const result = await checkAdminStatus(fd({ targetEmail: "admin@example.com" }));
    expect(result.success).toBe(true);
    expect(result.data?.isAdmin).toBe(true);
  });

  it("correctly reports false for a user without the admin role", async () => {
    mockRequireAdmin.mockResolvedValue({ email: "admin@example.com" });
    const result = await checkAdminStatus(fd({ targetEmail: "host@example.com" }));
    expect(result.success).toBe(true);
    expect(result.data?.isAdmin).toBe(false);
  });
});

describe("setHostRole", () => {
  it("does not downgrade an existing administrator to host", async () => {
    users.admin2 = { id: "admin2", email: "admin2@example.com", app_metadata: { role: "admin", someOtherClaim: "keep-me" } };
    mockRequireAdmin.mockResolvedValue({ email: "admin@example.com" });
    const result = await setHostRole(fd({ targetEmail: "admin2@example.com" }));
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/administrator|downgrade|overwrite/i);
    expect(updateUserCalls).toHaveLength(0);
    expect(roleRowUpdates).toHaveLength(0);
  });

  it("promotes a customer and explicitly normalizes mirrored role flags", async () => {
    mockRequireAdmin.mockResolvedValue({ email: "admin@example.com" });
    const result = await setHostRole(fd({ targetEmail: "host@example.com" }));
    expect(result.success).toBe(true);
    const authCall = updateUserCalls.find(c => c.userId === "host1");
    expect(authCall?.attrs.app_metadata.role).toBe("host");
    expect(authCall?.attrs.app_metadata.someOtherClaim).toBe(true);
    expect(roleRowUpdates).toContainEqual({ isAdmin: false, isHost: true, role: "host" });
  });

  it("reports a partial failure when Auth changes but no public profile row is updated", async () => {
    mockRequireAdmin.mockResolvedValue({ email: "admin@example.com" });
    mockDbReturning.mockResolvedValue([]);
    const result = await setHostRole(fd({ targetEmail: "host@example.com" }));
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Auth role metadata was updated.*mirror synchronization failed/i);
    expect(updateUserCalls.find(c => c.userId === "host1")?.attrs.app_metadata.role).toBe("host");
  });
});

