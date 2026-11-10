import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSupabaseServer: vi.fn(),
  getDb: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ getSupabaseServer: mocks.getSupabaseServer }));
vi.mock("@/db/client", () => ({ getDb: mocks.getDb }));

import { assertCanonicalActiveHostProfile, assertVerifiedAuthIdentity, assertVerifiedHostAuthIdentity, promoteHostRole } from "./hostRole";

function setup(options: {
  metadata?: Record<string, unknown>;
  authGetError?: boolean;
  authUpdateError?: boolean;
  missingUser?: boolean;
  missingProfile?: boolean;
} = {}) {
  const user = options.missingUser ? null : {
    id: "supabase-host-123",
    email: "host@example.test",
    email_confirmed_at: "2026-10-01T00:00:00.000Z",
    app_metadata: options.metadata ?? { role: "customer", customFlag: "preserve" },
  };
  const getUserById = vi.fn().mockResolvedValue({
    data: { user },
    error: options.authGetError ? { message: "private auth detail" } : null,
  });
  const updateUserById = vi.fn().mockResolvedValue({
    data: { user },
    error: options.authUpdateError ? { message: "private auth update detail" } : null,
  });
  mocks.getSupabaseServer.mockReturnValue({
    auth: { admin: { getUserById, updateUserById } },
  });

  const returning = vi.fn().mockResolvedValue(options.missingProfile ? [] : [{ id: "supabase-host-123" }]);
  const where = vi.fn().mockReturnValue({ returning });
  const set = vi.fn().mockReturnValue({ where });
  mocks.getDb.mockReturnValue({
    update: vi.fn(() => ({ set })),
  });
  return { getUserById, updateUserById, set, where, returning };
}

describe("assertVerifiedHostAuthIdentity", () => {
  beforeEach(() => vi.clearAllMocks());

  it("accepts only a current, email-confirmed host Auth principal", async () => {
    const getUserById = vi.fn().mockResolvedValue({
      data: { user: {
        id: "supabase-host-123",
        email: "Host@Example.Test",
        email_confirmed_at: "2026-10-01T00:00:00.000Z",
        app_metadata: { role: "host" },
      } },
      error: null,
    });
    mocks.getSupabaseServer.mockReturnValue({ auth: { admin: { getUserById } } });

    await expect(assertVerifiedHostAuthIdentity("supabase-host-123"))
      .resolves.toEqual({ email: "host@example.test", role: "host" });
  });

  it("accepts an admin-owned host listing when the admin principal is host-enabled", async () => {
    const getUserById = vi.fn().mockResolvedValue({
      data: { user: {
        id: "supabase-host-123",
        email: "admin@example.test",
        email_confirmed_at: "2026-10-01T00:00:00.000Z",
        app_metadata: { role: "admin" },
      } },
      error: null,
    });
    mocks.getSupabaseServer.mockReturnValue({ auth: { admin: { getUserById } } });

    await expect(assertVerifiedHostAuthIdentity("supabase-host-123"))
      .resolves.toEqual({ email: "admin@example.test", role: "admin" });
  });

  it.each([
    { id: "another-user", email: "host@example.test", email_confirmed_at: "2026-10-01T00:00:00.000Z", app_metadata: { role: "host" } },
    { id: "supabase-host-123", email: "host@example.test", email_confirmed_at: null, app_metadata: { role: "host" } },
    { id: "supabase-host-123", email: "host@example.test", email_confirmed_at: "2026-10-01T00:00:00.000Z", app_metadata: { role: "customer" } },
  ])("rejects a mismatched, unverified, or non-host Auth principal", async (user) => {
    const getUserById = vi.fn().mockResolvedValue({ data: { user }, error: null });
    mocks.getSupabaseServer.mockReturnValue({ auth: { admin: { getUserById } } });

    await expect(assertVerifiedHostAuthIdentity("supabase-host-123"))
      .rejects.toThrow(/current, verified Supabase host account/i);
  });

  it("fails closed when Auth cannot be reached", async () => {
    const getUserById = vi.fn().mockResolvedValue({ data: { user: null }, error: { message: "private" } });
    mocks.getSupabaseServer.mockReturnValue({ auth: { admin: { getUserById } } });

    await expect(assertVerifiedHostAuthIdentity("supabase-host-123"))
      .rejects.toThrow(/current, verified Supabase host account/i);
  });
});

describe("promoteHostRole", () => {
  beforeEach(() => vi.clearAllMocks());

  it("promotes a customer in app_metadata and the canonical profile mirror", async () => {
    const db = setup();

    await promoteHostRole("supabase-host-123");

    expect(db.getUserById).toHaveBeenCalledWith("supabase-host-123");
    expect(db.updateUserById).toHaveBeenCalledWith("supabase-host-123", {
      app_metadata: { customFlag: "preserve", role: "host" },
    });
    expect(db.set).toHaveBeenCalledWith({ isHost: true, isAdmin: false, role: "host" });
    expect(db.returning).toHaveBeenCalled();
  });

  it("keeps an existing host role and only repairs the profile mirror", async () => {
    const db = setup({ metadata: { role: "host", customFlag: "preserve" } });

    await promoteHostRole("supabase-host-123");

    expect(db.updateUserById).not.toHaveBeenCalled();
    expect(db.set).toHaveBeenCalledWith({ isHost: true, isAdmin: false, role: "host" });
  });

  it("never downgrades an existing administrator", async () => {
    const db = setup({ metadata: { role: "admin", customFlag: "preserve" } });

    await promoteHostRole("supabase-host-123");

    expect(db.updateUserById).not.toHaveBeenCalled();
    expect(db.set).toHaveBeenCalledWith({ isHost: true, isAdmin: true, role: "admin" });
  });

  it("preserves bootstrap-admin authority even if app_metadata lacks the admin role", async () => {
    const db = setup({ metadata: { role: "customer", customFlag: "preserve" } });

    await promoteHostRole("supabase-host-123", true);

    expect(db.updateUserById).toHaveBeenCalledWith("supabase-host-123", {
      app_metadata: { customFlag: "preserve", role: "admin" },
    });
    expect(db.set).toHaveBeenCalledWith({ isHost: true, isAdmin: true, role: "admin" });
  });

  it("blocks when Supabase cannot return the authenticated user", async () => {
    const db = setup({ authGetError: true });

    await expect(promoteHostRole("supabase-host-123")).rejects.toThrow(/Host access could not be synchronized/);
    expect(db.set).not.toHaveBeenCalled();
  });

  it("requires the live Auth email to match before host promotion", async () => {
    const db = setup();

    await expect(promoteHostRole("supabase-host-123", false, "different@example.test"))
      .rejects.toThrow(/Host access could not be synchronized/);
    expect(db.updateUserById).not.toHaveBeenCalled();
    expect(db.set).not.toHaveBeenCalled();
  });

  it("requires a live email verification timestamp before host promotion", async () => {
    const db = setup();
    const supabase = mocks.getSupabaseServer();
    supabase.auth.admin.getUserById.mockResolvedValue({
      data: { user: {
        id: "supabase-host-123",
        email: "host@example.test",
        email_confirmed_at: null,
        app_metadata: { role: "customer", customFlag: "preserve" },
      } },
      error: null,
    });

    await expect(promoteHostRole("supabase-host-123", false, "host@example.test"))
      .rejects.toThrow(/Host access could not be synchronized/);
    expect(db.updateUserById).not.toHaveBeenCalled();
    expect(db.set).not.toHaveBeenCalled();
  });

  it("blocks when updating Supabase app_metadata fails", async () => {
    const db = setup({ authUpdateError: true });

    await expect(promoteHostRole("supabase-host-123")).rejects.toThrow(/Host access could not be synchronized/);
    expect(db.set).not.toHaveBeenCalled();
  });

  it("blocks when the canonical public.users mirror row is missing", async () => {
    const db = setup({ missingProfile: true });

    await expect(promoteHostRole("supabase-host-123")).rejects.toThrow(/Host access could not be synchronized/);
  });

  it("rejects invalid UIDs before calling privileged Auth or database APIs", async () => {
    setup();

    await expect(promoteHostRole(" ")).rejects.toThrow(/Host access could not be synchronized/);
    expect(mocks.getSupabaseServer).not.toHaveBeenCalled();
    expect(mocks.getDb).not.toHaveBeenCalled();
  });
});

describe("assertCanonicalActiveHostProfile", () => {
  beforeEach(() => vi.clearAllMocks());

  function setupProfile(row: unknown) {
    const limit = vi.fn().mockResolvedValue(row ? [row] : []);
    const where = vi.fn().mockReturnValue({ limit });
    const from = vi.fn().mockReturnValue({ where });
    const select = vi.fn().mockReturnValue({ from });
    mocks.getDb.mockReturnValue({ select });
    return { select, from, where, limit };
  }

  it("accepts one active canonical host profile", async () => {
    const query = setupProfile({
      id: "host-123",
      supabaseUid: "host-123",
      role: "host",
      isHost: true,
      deletedAt: null,
    });

    await expect(assertCanonicalActiveHostProfile("host-123")).resolves.toBeUndefined();
    expect(query.where).toHaveBeenCalled();
    expect(query.limit).toHaveBeenCalledWith(1);
  });

  it("accepts the canonical admin profile for admin-owned seed listings", async () => {
    setupProfile({
      id: "admin-123",
      supabaseUid: "admin-123",
      role: "admin",
      isHost: true,
      deletedAt: null,
    });

    await expect(assertCanonicalActiveHostProfile("admin-123")).resolves.toBeUndefined();
  });

  it.each([
    null,
    { id: "host-123", supabaseUid: "legacy-uid", role: "host", isHost: true, deletedAt: null },
    { id: "host-123", supabaseUid: "host-123", role: "customer", isHost: false, deletedAt: null },
    { id: "host-123", supabaseUid: "host-123", role: "host", isHost: true, deletedAt: new Date() },
  ])("rejects missing, mismatched, demoted or deleted host profiles", async (row) => {
    setupProfile(row);

    await expect(assertCanonicalActiveHostProfile("host-123"))
      .rejects.toThrow(/active canonical host profile/i);
  });

  it("rejects invalid UIDs without querying the database", async () => {
    await expect(assertCanonicalActiveHostProfile(" ")).rejects.toThrow(/canonical active host profile/i);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });
});

describe("assertVerifiedAuthIdentity", () => {
  beforeEach(() => vi.clearAllMocks());

  it("accepts only the current matching Auth email with a verification timestamp", async () => {
    const getUserById = vi.fn().mockResolvedValue({
      data: { user: {
        id: "supabase-host-123",
        email: "Host@Example.Test",
        email_confirmed_at: "2026-10-01T00:00:00.000Z",
      } },
      error: null,
    });
    mocks.getSupabaseServer.mockReturnValue({ auth: { admin: { getUserById } } });

    await expect(assertVerifiedAuthIdentity("supabase-host-123", "host@example.test")).resolves.toBeUndefined();
    expect(getUserById).toHaveBeenCalledWith("supabase-host-123");
  });

  it("rejects a changed Auth email even when the DB mirror still has the old email", async () => {
    mocks.getSupabaseServer.mockReturnValue({
      auth: { admin: { getUserById: vi.fn().mockResolvedValue({
        data: { user: {
          id: "supabase-host-123",
          email: "new@example.test",
          email_confirmed_at: "2026-10-01T00:00:00.000Z",
        } },
        error: null,
      }) } },
    });

    await expect(assertVerifiedAuthIdentity("supabase-host-123", "host@example.test")).rejects.toThrow(/verified account changed/i);
  });

  it("rejects a now-unverified Auth email", async () => {
    mocks.getSupabaseServer.mockReturnValue({
      auth: { admin: { getUserById: vi.fn().mockResolvedValue({
        data: { user: { id: "supabase-host-123", email: "host@example.test", email_confirmed_at: null } },
        error: null,
      }) } },
    });

    await expect(assertVerifiedAuthIdentity("supabase-host-123", "host@example.test")).rejects.toThrow(/verified account changed/i);
  });
});
