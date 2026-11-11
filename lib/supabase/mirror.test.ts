import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getDb: vi.fn(),
}));

vi.mock("@/db/client", () => ({ getDb: mocks.getDb }));

import { ensureUserRow } from "./mirror";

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

function setup(selectResults: unknown[][], insertBehaviors: Array<"ok" | "unique" | "noop"> = []) {
  const queuedResults = [...selectResults];
  const insertValues: unknown[] = [];
  const selectCalls: unknown[] = [];
  const updateSet = vi.fn().mockReturnThis();
  const updateWhere = vi.fn().mockResolvedValue([]);
  const insertCalls: Array<{ values: unknown; conflictTarget?: unknown }> = [];

  const select = vi.fn(() => {
    const result = queuedResults.shift() ?? [];
    const query = {
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockImplementation((condition: unknown) => {
        selectCalls.push(condition);
        return query;
      }),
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
      updateSet(values);
      return {
        where: vi.fn((condition: unknown) => {
          updateWhere(condition);
          return Promise.resolve([]);
        }),
      };
    }),
  }));

  mocks.getDb.mockReturnValue({
    select,
    insert,
    update,
  });

  return { select, insert, insertValues, insertCalls, selectCalls, update, updateSet, updateWhere };
}

describe("ensureUserRow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("ADMIN_EMAIL", "");
    vi.stubEnv("NEXT_PUBLIC_ADMIN_EMAIL", "");
  });

  it("creates a canonical profile keyed by the exact Supabase UID", async () => {
    const db = setup([
      [], // exact canonical profile does not exist
      [], // no legacy profile is already mapped to this Supabase UID
      [], // email is not already owned by a legacy profile
      [], // phone is not already owned by a legacy profile
      [{ id: claims.uid, supabaseUid: claims.uid }], // post-insert verification
    ]);

    await ensureUserRow(claims);

    expect(db.insertValues).toHaveLength(1);
    expect(db.insertValues[0]).toMatchObject({
      id: claims.uid,
      supabaseUid: claims.uid,
      email: claims.email,
      phone: claims.phone,
      role: "customer",
    });
  });

  it("does not merge a Supabase identity into a legacy profile with a matching email", async () => {
    const db = setup([
      [],
      [],
      [{ id: "legacy-firebase-uid" }],
      [],
      [{ id: claims.uid, supabaseUid: claims.uid }],
    ]);

    await ensureUserRow(claims);

    expect(db.insertValues[0]).toMatchObject({
      id: claims.uid,
      supabaseUid: claims.uid,
      email: null,
      phone: claims.phone,
    });
    expect(db.insertValues[0]).not.toMatchObject({ id: "legacy-firebase-uid" });
  });

  it("does not attach a phone number already held by another legacy profile", async () => {
    const db = setup([
      [],
      [],
      [],
      [{ id: "legacy-firebase-uid" }],
      [{ id: claims.uid, supabaseUid: claims.uid }],
    ]);

    await ensureUserRow(claims);

    expect(db.insertValues[0]).toMatchObject({
      id: claims.uid,
      supabaseUid: claims.uid,
      email: claims.email,
      phone: null,
    });
  });

  it("retries once with contact fields detached after a concurrent unique-index race", async () => {
    const db = setup([
      [], // canonical UID lookup
      [], // no legacy Supabase UID mapping
      [], // email preflight
      [], // phone preflight
      [], // canonical lookup after insert race
      [{ id: claims.uid, supabaseUid: claims.uid }], // fallback insert succeeded
    ], ["unique", "ok"]);

    await ensureUserRow(claims);

    expect(db.insertValues).toHaveLength(2);
    expect(db.insertValues[0]).toMatchObject({ email: claims.email, phone: claims.phone });
    expect(db.insertValues[1]).toMatchObject({
      id: claims.uid,
      supabaseUid: claims.uid,
      email: null,
      phone: null,
    });
  });

  it("refreshes an existing profile without overwriting trusted profile or role fields", async () => {
    const db = setup([
      [{ id: claims.uid, supabaseUid: claims.uid }],
      [{ id: claims.uid, supabaseUid: claims.uid }],
    ]);

    await ensureUserRow({ ...claims, email: "changed@example.test", role: "admin", isAdmin: true });

    expect(db.insert).not.toHaveBeenCalled();
    expect(db.updateSet).toHaveBeenCalledWith(expect.objectContaining({
      supabaseUid: claims.uid,
      lastSeenAt: expect.any(Date),
    }));
    expect(db.updateSet).not.toHaveBeenCalledWith(expect.objectContaining({
      email: "changed@example.test",
      role: "admin",
      isAdmin: true,
      isHost: true,
      name: "Person",
    }));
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


  it("fails closed when a Supabase UID is already attached to a legacy profile", async () => {
    const db = setup([
      [], // no canonical profile keyed by this Auth UID
      [
        { id: "legacy-firebase-profile-a", supabaseUid: claims.uid },
        { id: "legacy-firebase-profile-b", supabaseUid: claims.uid },
      ], // ambiguous legacy crosswalk
    ]);

    await expect(ensureUserRow(claims)).rejects.toThrow(
      "Supabase UID is already mapped to legacy profile(s)",
    );
    expect(db.insert).not.toHaveBeenCalled();
    expect(db.update).not.toHaveBeenCalled();
    expect(db.select).toHaveBeenCalledTimes(2);
  });

  it("fails closed when a canonical row and a legacy row share the same Supabase UID", async () => {
    const db = setup([
      [{ id: claims.uid, supabaseUid: claims.uid }],
      [
        { id: claims.uid, supabaseUid: claims.uid },
        { id: "legacy-firebase-profile", supabaseUid: claims.uid },
      ],
    ]);

    await expect(ensureUserRow(claims)).rejects.toThrow(
      "Supabase UID is already mapped to legacy profile(s)",
    );
    expect(db.update).not.toHaveBeenCalled();
  });

  it("rejects an invalid UID before database work", async () => {
    const db = setup([]);

    await expect(ensureUserRow({ ...claims, uid: " " })).rejects.toThrow(
      "A valid Supabase Auth UID is required",
    );
    expect(db.select).not.toHaveBeenCalled();
  });
});
