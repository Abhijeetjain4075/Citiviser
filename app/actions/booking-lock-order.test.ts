import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  dbAtomic: vi.fn(),
  getDb: vi.fn(),
  dispatchNotification: vi.fn(),
  generateId: vi.fn(),
  auditTx: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireAuth: mocks.requireAuth }));
vi.mock("@/db/client", () => ({ dbAtomic: mocks.dbAtomic, getDb: mocks.getDb }));
vi.mock("@/db/repo/notifications", () => ({ dispatchNotification: mocks.dispatchNotification }));
vi.mock("@/lib/id", () => ({ generateId: mocks.generateId }));
vi.mock("@/lib/audit", () => ({ auditTx: mocks.auditTx }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import { submitUTR } from "./booking";

const caller = {
  uid: "guest-123",
  email: "guest@example.test",
  emailVerified: true,
  isAdmin: false,
  isHost: false,
};

const venue = {
  id: "venue-123",
  slug: "garden-banquet",
  propertyName: "Garden Banquet",
  city: "Noida",
  coverImage: "https://res.cloudinary.com/demo/image/upload/v1/garden.jpg",
  ownerUid: "host-123",
  ownerEmail: "host@example.test",
  ownerName: "Host",
  ownerPhone: "9876543210",
  hostUpiId: "host@upi",
  status: "published",
  deletedAt: null,
};

const lead = {
  id: "lead-123",
  venueId: "venue-123",
  guestUid: "guest-123",
  guestName: "Guest Example",
  guestEmail: "guest@example.test",
  guestPhone: "9876543210",
  eventDate: "2099-06-15",
  guestCount: 100,
  eventType: "Wedding",
  timeSlot: "18:00",
  hostQuoteAmount: "50000.00",
  expiresAt: new Date("2099-05-01T00:00:00.000Z"),
  status: "quoted",
};

function makeForm() {
  const form = new FormData();
  form.set("leadId", lead.id);
  form.set("venueId", venue.id);
  form.set("utr", "ABCD12345678");
  return form;
}

function setup(rowsOverride?: unknown[][]) {
  // Query sequence inside submitUTR:
  // 0) un-locked lead pointer read;
  // 1) venue row lock;
  // 2) lead row lock;
  // 3) active booking conflict check, or the existing booking on a retry;
  // 4) UTR ledger lock.
  const rows = rowsOverride ?? [
    [{ venueId: lead.venueId }],
    [venue],
    [lead],
    [],
    [],
  ];
  let index = 0;
  const forUpdateOrder: number[] = [];
  const inserts: unknown[] = [];
  const updates: unknown[] = [];

  const tx = {
    select: vi.fn(() => {
      const queryIndex = index++;
      const resultRows = rows[queryIndex] ?? [];
      const lock = vi.fn().mockImplementation((mode: string) => {
        forUpdateOrder.push(queryIndex);
        expect(mode).toBe("update");
        return Promise.resolve(resultRows);
      });
      const limit = vi.fn(() => {
        if ([1, 2, 4].includes(queryIndex)) return { for: lock };
        return Promise.resolve(resultRows);
      });
      return {
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        limit,
      };
    }),
    insert: vi.fn(() => ({
      values: vi.fn().mockImplementation(async (value: unknown) => {
        inserts.push(value);
        return undefined;
      }),
    })),
    update: vi.fn(() => ({
      set: vi.fn().mockImplementation((value: unknown) => {
        updates.push(value);
        return { where: vi.fn().mockResolvedValue(undefined) };
      }),
    })),
  };

  mocks.dbAtomic.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback(tx));
  return { tx, forUpdateOrder, inserts, updates };
}

describe("submitUTR venue/lead lock ordering", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuth.mockResolvedValue(caller);
    mocks.dispatchNotification.mockResolvedValue(undefined);
    mocks.generateId.mockReturnValue("booking-created-123");
    mocks.auditTx.mockResolvedValue(undefined);
    mocks.revalidatePath.mockReturnValue(undefined);
  });

  it("locks the venue before the lead and creates the booking inside one transaction", async () => {
    const { tx, forUpdateOrder, inserts, updates } = setup();

    const result = await submitUTR(makeForm());

    expect(result.success).toBe(true);
    expect(mocks.dbAtomic).toHaveBeenCalledTimes(1);
    expect(forUpdateOrder).toEqual([1, 2, 4]);
    expect(inserts).toHaveLength(2);
    expect(inserts[0]).toMatchObject({
      id: "booking-created-123",
      venueId: venue.id,
      leadId: lead.id,
      status: "utr_submitted",
      ownerUid: venue.ownerUid,
      guestUid: caller.uid,
    });
    expect(inserts[1]).toMatchObject({
      utr: "ABCD12345678",
      bookingId: "booking-created-123",
      leadId: lead.id,
      guestUid: caller.uid,
    });
    expect(updates).toContainEqual(expect.objectContaining({ status: "pending_utr" }));
    expect(tx.select).toHaveBeenCalledTimes(5);
  });

  it("returns the original booking on a duplicate retry after commit", async () => {
    const existing = {
      id: "booking-created-123",
      leadId: lead.id,
      guestUid: caller.uid,
      ownerUid: venue.ownerUid,
      venueName: venue.propertyName,
      guestName: lead.guestName,
      eventDate: lead.eventDate,
      utr: "ABCD12345678",
      status: "utr_submitted",
      deletedAt: null,
    };
    const { forUpdateOrder, inserts, updates } = setup([
      [{ venueId: lead.venueId }],
      [venue],
      [{ ...lead, status: "pending_utr" }],
      [existing],
    ]);

    const result = await submitUTR(makeForm());

    expect(result.success).toBe(true);
    expect(inserts).toHaveLength(0);
    expect(updates).toHaveLength(0);
    expect(forUpdateOrder).toEqual([1, 2]);
    expect(mocks.dispatchNotification).not.toHaveBeenCalled();
  });

  it("does not treat a different UTR on the same lead as a retry", async () => {
    const { inserts } = setup([
      [{ venueId: lead.venueId }],
      [venue],
      [{ ...lead, status: "pending_utr" }],
      [],
    ]);
    const form = makeForm();
    form.set("utr", "WXYZ12345678");

    const result = await submitUTR(form);

    expect(result.success).toBe(false);
    expect(inserts).toHaveLength(0);
  });

  it("fails without a booking when the preview lead is missing", async () => {
    const { tx } = setup();
    const noLeadRows = [
      [],
      [venue],
      [lead],
      [],
      [],
    ];
    let index = 0;
    const select = vi.fn(() => {
      const i = index++;
      const resultRows = noLeadRows[i] ?? [];
      return {
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        limit: vi.fn(() => Promise.resolve(resultRows)),
      };
    });
    tx.select.mockImplementation(select as typeof tx.select);
    const result = await submitUTR(makeForm());
    expect(result.success).toBe(false);
    expect(tx.insert).not.toHaveBeenCalled();
  });
});
