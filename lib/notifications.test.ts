import { describe, it, expect, vi, beforeEach } from "vitest";

// notifications.ts uses direct doc/query .get() calls and adminDb.batch(),
// a different Firestore surface than the transaction-based booking.ts --
// this mock is shaped specifically for that pattern.

interface Notif { id: string; uid: string; read: boolean }

let notifs: Record<string, Notif>;
const updateCalls: Array<{ id: string; data: any }> = [];
let batchCommitted = false;
let forceGetError = false;
let forceQueryError = false;

function collection(name: string) {
  if (name !== "notifications") throw new Error(`Unexpected collection in test: ${name}`);
  return {
    doc: (id: string) => ({
      id,
      get: async () => {
        if (forceGetError) throw new Error("Simulated network failure");
        const n = notifs[id];
        return { exists: !!n, data: () => n };
      },
      update: async (data: any) => { updateCalls.push({ id, data }); if (notifs[id]) notifs[id].read = data.read; },
    }),
    where: (field: string, _op: string, value: any) => ({
      where: (field2: string, _op2: string, value2: any) => ({
        get: async () => {
          if (forceQueryError) throw new Error("Simulated network failure");
          const matches = Object.values(notifs).filter(n => (n as any)[field] === value && (n as any)[field2] === value2);
          return { docs: matches.map(n => ({ ref: { id: n.id }, id: n.id })) };
        },
      }),
    }),
  };
}

vi.mock("@/lib/firebaseAdmin", () => ({
  get adminDb() {
    return {
      collection,
      batch: () => ({
        update: (ref: { id: string }, data: any) => { updateCalls.push({ id: ref.id, data }); },
        commit: async () => { batchCommitted = true; updateCalls.forEach(c => { if (notifs[c.id]) notifs[c.id].read = c.data.read; }); },
      }),
    };
  },
  FieldValue: { serverTimestamp: () => "MOCK_TIMESTAMP" },
}));

const { markNotificationRead, markAllRead } = await import("./notifications");

beforeEach(() => {
  notifs = {
    n1: { id: "n1", uid: "user1", read: false },
    n2: { id: "n2", uid: "user1", read: false },
    n3: { id: "n3", uid: "user2", read: false }, // belongs to a different user
  };
  updateCalls.length = 0;
  batchCommitted = false;
  forceGetError = false;
  forceQueryError = false;
});

describe("markNotificationRead", () => {
  it("marks a notification read when the caller is its genuine owner", async () => {
    await markNotificationRead("n1", "user1");
    expect(notifs.n1.read).toBe(true);
  });

  // The actual security boundary: a caller must not be able to mark someone
  // else's notification as read just by knowing or guessing its ID.
  it("does nothing when the caller is not the notification's owner", async () => {
    await markNotificationRead("n3", "user1"); // n3 belongs to user2
    expect(notifs.n3.read).toBe(false);
    expect(updateCalls).toHaveLength(0);
  });

  it("does nothing when the notification does not exist", async () => {
    await markNotificationRead("MISSING", "user1");
    expect(updateCalls).toHaveLength(0);
  });

  // Design intent: this function is documented as "non-critical" and should
  // degrade silently rather than throw, since a failed read-receipt should
  // never break the page it's called from.
  it("does not throw when the underlying Firestore call fails", async () => {
    forceGetError = true;
    await expect(markNotificationRead("n1", "user1")).resolves.toBeUndefined();
  });
});

describe("markAllRead", () => {
  it("marks every unread notification belonging to the given user as read", async () => {
    await markAllRead("user1");
    expect(batchCommitted).toBe(true);
    expect(notifs.n1.read).toBe(true);
    expect(notifs.n2.read).toBe(true);
  });

  it("does not touch another user's notifications", async () => {
    await markAllRead("user1");
    expect(notifs.n3.read).toBe(false); // belongs to user2, untouched
  });

  it("does not throw when the underlying Firestore query fails", async () => {
    forceQueryError = true;
    await expect(markAllRead("user1")).resolves.toBeUndefined();
    expect(batchCommitted).toBe(false); // confirms it genuinely failed before reaching commit, not that it vacuously succeeded
  });
});
