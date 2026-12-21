import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getDb: vi.fn(),
}));

vi.mock("@/db/client", () => ({ getDb: mocks.getDb }));

import {
  AccountDeletedError,
  IdentityMappingConflictError,
  ensureUserRow,
} from "./mirror";

const claims = {
  uid: "supabase-user-123",
  email: "person@example.test",
  phone: "+919876543210",
  name: "Person",
  picture: "https://example.test/avatar.png",
  emailVerified: true,
  role: "customer" as const,
  isAdmin: false,
  isHost: false,
};

function setup(
  selectResults: unknown[][],
  insertBehaviors: Array<"ok" | "unique" | "noop"> = [],
) {
  const queuedResults = [...selectResults];
  const insertValues: unknown[] = [];
  const updateSets: unknown[] = [];
  const insertCalls: Array<{ values: unknown; conflictTarget?: unknown }> = [];

  const select = vi.fn(() => {
    const result = queuedResults.shift() ?? [];
    const query = {
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue(result),
    };
    return query;
  });

  const insert = vi.fn(() => ({
    values: vi.fn((values: unknown) => {
      insertValues.push(values);
      const behavior = insertBehaviors.shift() ?? "ok";
      return {
        onConflictDoNothing: vi.fn().mockImplementation(async (options?: unknown) => {
          insertCalls.push({ values, conflictTarget: options });
          if (behavior === "unique") {
            const error = new Error("duplicate key");
            Object.assign(error, { code: "23505" });
            throw error;
          }
          return behavior === "noop" ? [] : [{ id: claims.uid }];
        }),
      };
    }),
  }));

  const update = vi.fn(() => ({
    set: vi.fn((values: unknown) => {
      updateSets.push(values);
      return {
        where: vi.fn().mockResolvedValue([]),
      };
    }),
  }));

  mocks.getDb.mockReturnValue({ select, insert, update });

  return { select, insert, insertValues, insertCalls, update, updateSets };
}

describe("ensureUserRow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("ADMIN_EMAIL", "");
    vi.stubEnv("NEXT_PUBLIC_ADMIN_EMAIL", "");
  });

  it("creates a canonical profile keyed by the exact Supabase UID", async () => {
    const db = setup([
      [], // no legacy profile claims this Supabase UID
      [], // exact canonical profile does not exist
      [], // email is not owned by another profile
      [], // phone is not owned by another profile
      [{ id: claims.uid, supabaseUid: claims.uid, deletedAt: null }],
    ]);

    await ensureUserRow(claims);

    expect(db.insertValues).toHaveLength(1);
    expect(db.insertValues[0]).toMatchObject({
      id: claims.uid,
      supabaseUid: claims.uid,
      email: claims.email,
      phone: claims.phone,
      role: "customer",
      emailVerified: true,
    });
  });

  it("does not merge a Supabase identity into a legacy profile with a matching email", async () => {
    const db = setup([
      [],
      [],
      [{ id: "legacy-firebase-uid" }],
      [],
      [{ id: claims.uid, supabaseUid: claims.uid, deletedAt: null }],
    ]);

    await ensureUserRow(claims);

    expect(db.insertValues[0]).toMatchObject({
      id: claims.uid,
      supabaseUid: claims.uid,
      email: null,
      phone: claims.phone,
      // A profile with no stored verified contact never carries the flag.
      emailVerified: false,
    });
    expect(db.insertValues[0]).not.toMatchObject({ id: "legacy-firebase-uid" });
  });

  it("does not attach a phone number already held by another legacy profile", async () => {
    const db = setup([
      [],
      [],
      [],
      [{ id: "legacy-firebase-uid" }],
      [{ id: claims.uid, supabaseUid: claims.uid, deletedAt: null }],
    ]);

    await ensureUserRow(claims);

    expect(db.insertValues[0]).toMatchObject({
      id: claims.uid,
      supabaseUid: claims.uid,
      email: claims.email,
      phone: null,
      // The email is stored and verified; only the colliding phone is detached.
      emailVerified: true,
    });
  });

  it("retries once with contact fields detached after a concurrent unique-index race", async () => {
    const db = setup([
      [],
      [],
      [],
      [],
      [], // canonical lookup after the lost insert race
      [{ id: claims.uid, supabaseUid: claims.uid, deletedAt: null }],
    ], ["unique", "ok"]);

    await ensureUserRow(claims);

    expect(db.insertValues).toHaveLength(2);
    expect(db.insertValues[0]).toMatchObject({ email: claims.email, phone: claims.phone });
    expect(db.insertValues[1]).toMatchObject({
      id: claims.uid,
      supabaseUid: claims.uid,
      email: null,
      phone: null,
      emailVerified: false,
    });
  });

  it("refreshes an existing profile without overwriting trusted role fields", async () => {
    const db = setup([
      [{ id: claims.uid, supabaseUid: claims.uid }],
      [{
        id: claims.uid,
        supabaseUid: claims.uid,
        email: claims.email,
        deletedAt: null,
      }],
    ]);

    await ensureUserRow({ ...claims, email: "changed@example.test", role: "admin", isAdmin: true });

    expect(db.insert).not.toHaveBeenCalled();
    expect(db.updateSets).toHaveLength(1);
    expect(db.updateSets[0]).toMatchObject({
      supabaseUid: claims.uid,
      emailVerified: true,
      lastSeenAt: expect.any(Date),
    });
    // The role and identity name are not rewritten by a routine sign-in.
    expect(db.updateSets[0]).not.toMatchObject({
      role: "admin",
      isAdmin: true,
      isHost: true,
      name: "Person",
    });
  });

  it("adopts a changed verified Auth email only when no other profile owns it", async () => {
    const db = setup([
      [{ id: claims.uid, supabaseUid: claims.uid }],
      [{
        id: claims.uid,
        supabaseUid: claims.uid,
        email: "old@example.test",
        deletedAt: null,
      }],
      [], // normalized new email is free
    ]);

    await ensureUserRow(claims);

    expect(db.updateSets[0]).toMatchObject({
      email: claims.email,
      emailVerified: true,
    });
  });

  it("fails the verified flag closed when a changed email is owned by another profile", async () => {
    const db = setup([
      [{ id: claims.uid, supabaseUid: claims.uid }],
      [{
        id: claims.uid,
        supabaseUid: claims.uid,
        email: "old@example.test",
        deletedAt: null,
      }],
      [{ id: "legacy-profile" }],
    ]);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    await ensureUserRow(claims);

    expect(db.updateSets[0]).toMatchObject({ emailVerified: false });
    expect(db.updateSets[0]).not.toHaveProperty("email");
    expect(warnSpy.mock.calls.flat().join(" ")).not.toContain(claims.email);
    warnSpy.mockRestore();
  });

  it("drops a stale verified flag after the Auth email is no longer confirmed", async () => {
    const db = setup([
      [{ id: claims.uid, supabaseUid: claims.uid }],
      [{
        id: claims.uid,
        supabaseUid: claims.uid,
        email: claims.email,
        deletedAt: null,
      }],
    ]);

    await ensureUserRow({ ...claims, emailVerified: false });

    expect(db.updateSets[0]).toMatchObject({ emailVerified: false });
    expect(db.updateSets[0]).not.toHaveProperty("email");
  });

  it("fails closed on a deleted canonical profile without resurrecting it", async () => {
    const db = setup([
      [{ id: claims.uid, supabaseUid: claims.uid }],
      [{
        id: claims.uid,
        supabaseUid: claims.uid,
        email: claims.email,
        deletedAt: new Date("2026-01-01T00:00:00.000Z"),
      }],
    ]);

    await expect(ensureUserRow(claims)).rejects.toBeInstanceOf(AccountDeletedError);
    expect(db.update).not.toHaveBeenCalled();
    expect(db.insert).not.toHaveBeenCalled();
  });

  it("fails closed when a Supabase UID is already attached to a legacy profile", async () => {
    const db = setup([
      [{ id: "legacy-firebase-profile", supabaseUid: claims.uid }],
    ]);

    await expect(ensureUserRow(claims)).rejects.toMatchObject({
      name: "IdentityMappingConflictError",
      reason: "ambiguous_uid",
    });
    expect(db.insert).not.toHaveBeenCalled();
    expect(db.update).not.toHaveBeenCalled();
    expect(db.select).toHaveBeenCalledTimes(1);
  });

  it("fails closed when two profiles claim the same Supabase UID", async () => {
    const db = setup([
      [
        { id: claims.uid, supabaseUid: claims.uid },
        { id: "legacy-firebase-profile", supabaseUid: claims.uid },
      ],
    ]);

    await expect(ensureUserRow(claims)).rejects.toBeInstanceOf(
      IdentityMappingConflictError,
    );
    expect(db.insert).not.toHaveBeenCalled();
    expect(db.update).not.toHaveBeenCalled();
  });

  it("fails closed when a canonical row stores a different Supabase UID", async () => {
    const db = setup([
      [{ id: claims.uid, supabaseUid: claims.uid }],
      [{
        id: claims.uid,
        supabaseUid: "different-uid",
        email: claims.email,
        deletedAt: null,
      }],
    ]);

    await expect(ensureUserRow(claims)).rejects.toMatchObject({
      name: "IdentityMappingConflictError",
      reason: "canonical_mismatch",
    });
    expect(db.update).not.toHaveBeenCalled();
  });

  it("fails visibly when neither the primary nor fallback insert creates the UID profile", async () => {
    const db = setup([
      [],
      [],
      [],
      [],
      [],
      [],
    ], ["noop", "noop"]);

    await expect(ensureUserRow(claims)).rejects.toThrow(
      "Could not create the canonical public.users profile for this Supabase Auth UID.",
    );
    expect(db.insertValues).toHaveLength(2);
  });

  it("rejects an invalid UID before database work", async () => {
    const db = setup([]);

    await expect(ensureUserRow({ ...claims, uid: " " })).rejects.toThrow(
      "A valid Supabase Auth UID is required",
    );
    expect(db.select).not.toHaveBeenCalled();
  });
});

describe("ensureUserRow authorization and log privacy", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("does not mirror admin or host for an unverified bootstrap email", async () => {
    vi.stubEnv("ADMIN_EMAIL", claims.email);
    const db = setup([
      [],
      [],
      [],
      [],
      [{ id: claims.uid, supabaseUid: claims.uid, deletedAt: null }],
    ]);

    await ensureUserRow({
      ...claims,
      emailVerified: false,
      isAdmin: false,
      isHost: false,
    });

    expect(db.insertValues[0]).toMatchObject({
      isAdmin: false,
      isHost: false,
      role: "customer",
    });
  });

  it("mirrors admin only when the bootstrap email is verified", async () => {
    vi.stubEnv("ADMIN_EMAIL", claims.email);
    const db = setup([
      [],
      [],
      [],
      [],
      [{ id: claims.uid, supabaseUid: claims.uid, deletedAt: null }],
    ]);

    await ensureUserRow({ ...claims, emailVerified: true });

    expect(db.insertValues[0]).toMatchObject({
      isAdmin: true,
      isHost: true,
      role: "admin",
    });
  });

  it("never writes a raw UID to the warning log", async () => {
    vi.stubEnv("ADMIN_EMAIL", "");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    setup([
      [],
      [],
      [{ id: "legacy-owner" }],
      [],
      [{ id: claims.uid, supabaseUid: claims.uid, deletedAt: null }],
    ]);

    await ensureUserRow(claims);

    // Serialise the whole payload so a nested field cannot hide the raw UID.
    const text = JSON.stringify(warn.mock.calls);
    expect(text).not.toContain(claims.uid);
    expect(text).toContain("id_");
    warn.mockRestore();
  });
});
