import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getDb: vi.fn(),
  dbAtomic: vi.fn(),
  auditTx: vi.fn(),
}));

vi.mock("../client", () => ({
  getDb: mocks.getDb,
  dbAtomic: mocks.dbAtomic,
}));
vi.mock("@/lib/audit", () => ({
  auditTx: mocks.auditTx,
}));

import { hardDeleteBooking } from "./bookings";

const baseBooking = {
  id: "book_1",
  leadId: "lead_1",
  status: "slot_locked",
  utr: null as string | null,
  utrSubmittedAt: null as Date | null,
  utrVerified: false,
  utrVerifiedAt: null,
  utrRejectedReason: null,
  deletedAt: null as Date | null,
};

function setupTx(booking: unknown, ledgerRows: unknown[]) {
  const lockOrder: string[] = [];
  let selectIndex = 0;
  const select = vi.fn(() => ({
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn(() => {
      if (selectIndex++ === 0) {
        return {
          for: vi.fn((mode: string) => {
            expect(mode).toBe("update");
            lockOrder.push("booking");
            return Promise.resolve(booking ? [booking] : []);
          }),
        };
      }
      return Promise.resolve([]);
    }),
    for: vi.fn((mode: string) => {
      expect(mode).toBe("update");
      lockOrder.push("ledger");
      return Promise.resolve(ledgerRows);
    }),
  }));

  const updates: unknown[] = [];
  const updateSetWhere = vi.fn().mockResolvedValue(undefined);
  const update = vi.fn(() => ({
    set: vi.fn((value: unknown) => {
      updates.push(value);
      return { where: updateSetWhere };
    }),
  }));

  const deleteWhere = vi.fn().mockResolvedValue(undefined);
  const del = vi.fn(() => ({ where: deleteWhere }));

  const tx = { select, update, delete: del };
  mocks.dbAtomic.mockImplementation(async (fn: (t: unknown) => Promise<unknown>) => fn(tx));
  return { tx, lockOrder, updates, updateSetWhere, del, deleteWhere };
}

describe("hardDeleteBooking archival semantics and lock order", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auditTx.mockResolvedValue(undefined);
  });

  it("archives a confirmed ledger-backed booking without rewriting status or ledger", async () => {
    const db = setupTx(
      { ...baseBooking, status: "confirmed", utr: "ABC123456789", utrVerified: true },
      [{ utr: "ABC123456789" }],
    );

    await hardDeleteBooking("book_1", { actor: { uid: "admin-1" } });

    expect(db.lockOrder).toEqual(["booking", "ledger"]);
    expect(db.del).not.toHaveBeenCalled();
    // One booking update (deletedAt only) + one lead reconcile update; no ledger update.
    expect(db.updates).toHaveLength(2);
    expect(db.updates[0]).toMatchObject({ deletedAt: expect.any(Date) });
    expect(db.updates[0]).not.toHaveProperty("status");
    expect(db.updates[0]).not.toHaveProperty("utrVerified");
    expect(db.updates[1]).toMatchObject({ status: "archived" });
    expect(mocks.auditTx).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: "booking.admin.archive" }),
    );
  });

  it("archives a terminal completed booking with no ledger row", async () => {
    const db = setupTx({ ...baseBooking, status: "completed" }, []);

    await hardDeleteBooking("book_1");

    expect(db.del).not.toHaveBeenCalled();
    expect(db.updates[0]).toMatchObject({ deletedAt: expect.any(Date) });
  });

  it("treats a legacy booking.utr without a ledger row as payment history (F-050)", async () => {
    const db = setupTx(
      { ...baseBooking, status: "utr_submitted", utr: "LEGACY123456" },
      [],
    );

    await hardDeleteBooking("book_1");

    expect(db.del).not.toHaveBeenCalled();
    expect(db.updates[0]).toMatchObject({ deletedAt: expect.any(Date) });
    expect(db.updates[0]).not.toHaveProperty("status");
  });

  it("physically deletes only a pristine slot_locked booking with no payment evidence", async () => {
    const db = setupTx(baseBooking, []);

    await hardDeleteBooking("book_1");

    expect(db.del).toHaveBeenCalledTimes(1);
    expect(db.deleteWhere).toHaveBeenCalledTimes(1);
    expect(db.updates).toHaveLength(1);
    expect(db.updates[0]).toMatchObject({ status: "quoted" });
    expect(mocks.auditTx).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: "booking.admin.delete" }),
    );
  });

  it("archives an inconsistent utr_submitted booking with no payment evidence", async () => {
    const db = setupTx(
      { ...baseBooking, status: "utr_submitted", utr: null, utrSubmittedAt: null, utrVerified: false },
      [],
    );

    await hardDeleteBooking("book_1");

    expect(db.del).not.toHaveBeenCalled();
    expect(db.updates[0]).toMatchObject({ deletedAt: expect.any(Date) });
  });

  it("archives an unknown or unsupported booking status", async () => {
    const db = setupTx(
      { ...baseBooking, status: "quoted", utr: null, utrSubmittedAt: null, utrVerified: false },
      [],
    );

    await hardDeleteBooking("book_1");

    expect(db.del).not.toHaveBeenCalled();
    expect(db.updates[0]).toMatchObject({ deletedAt: expect.any(Date) });
  });

  it("is idempotent when the booking is already missing or archived", async () => {
    const missing = setupTx(null, []);
    await hardDeleteBooking("book_1");
    expect(missing.del).not.toHaveBeenCalled();
    expect(missing.tx.update).not.toHaveBeenCalled();

    vi.clearAllMocks();
    mocks.auditTx.mockResolvedValue(undefined);
    const archived = setupTx({ ...baseBooking, deletedAt: new Date() }, []);
    await hardDeleteBooking("book_1");
    expect(archived.del).not.toHaveBeenCalled();
    expect(archived.tx.update).not.toHaveBeenCalled();
  });
});
