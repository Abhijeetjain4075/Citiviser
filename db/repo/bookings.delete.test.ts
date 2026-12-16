import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getDb: vi.fn(),
  dbAtomic: vi.fn(),
}));

vi.mock("../client", () => ({
  getDb: mocks.getDb,
  dbAtomic: mocks.dbAtomic,
}));

import { hardDeleteBooking } from "./bookings";

function setupTx(ledgerRows: unknown[]) {
  const limit = vi.fn().mockResolvedValue(ledgerRows);
  const selectWhere = vi.fn(() => ({ limit }));
  const selectFrom = vi.fn(() => ({ where: selectWhere }));

  const ledgerSetWhere = vi.fn().mockResolvedValue(undefined);
  const ledgerSet = vi.fn(() => ({ where: ledgerSetWhere }));
  const bookingSetWhere = vi.fn().mockResolvedValue(undefined);
  const bookingSet = vi.fn(() => ({ where: bookingSetWhere }));
  const update = vi.fn()
    .mockReturnValueOnce({ set: ledgerSet })
    .mockReturnValueOnce({ set: bookingSet });

  const deleteWhere = vi.fn().mockResolvedValue(undefined);
  const del = vi.fn(() => ({ where: deleteWhere }));

  const tx = {
    select: vi.fn(() => ({ from: selectFrom })),
    update,
    delete: del,
  };
  mocks.dbAtomic.mockImplementation(async (fn: (t: unknown) => Promise<unknown>) => fn(tx));
  return { tx, limit, update, ledgerSet, bookingSet, del, deleteWhere };
}

describe("hardDeleteBooking UTR ledger preservation", () => {
  beforeEach(() => vi.clearAllMocks());

  it("soft-deletes a booking with UTR history and burns the ledger row", async () => {
    const db = setupTx([{ utr: "ABC123456789" }]);

    await hardDeleteBooking("book_1");

    expect(mocks.getDb).not.toHaveBeenCalled();
    expect(mocks.dbAtomic).toHaveBeenCalledTimes(1);
    expect(db.del).not.toHaveBeenCalled();
    expect(db.update).toHaveBeenCalledTimes(2);
    expect(db.ledgerSet).toHaveBeenCalledWith(expect.objectContaining({ status: "rejected" }));
    expect(db.bookingSet).toHaveBeenCalledWith(expect.objectContaining({
      status: "cancelled",
      deletedAt: expect.any(Date),
    }));
  });

  it("hard-deletes a booking that has no UTR ledger row", async () => {
    const db = setupTx([]);

    await hardDeleteBooking("book_2");

    expect(db.update).not.toHaveBeenCalled();
    expect(db.del).toHaveBeenCalledTimes(1);
    expect(db.deleteWhere).toHaveBeenCalledTimes(1);
  });
});
