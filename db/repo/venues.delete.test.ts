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

import { hardDeleteVenue } from "./venues";

function setupTx(opts: { venue?: boolean; leads?: unknown[]; bookings?: unknown[]; reviews?: unknown[] } = {}) {
  const rows = [
    opts.venue === false ? [] : [{ id: "venue_1" }],
    opts.leads ?? [],
    opts.bookings ?? [],
    opts.reviews ?? [],
  ];
  let index = 0;
  const select = vi.fn(() => ({
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn(() => {
      const i = index++;
      if (i === 0) {
        return { for: vi.fn().mockResolvedValue(rows[0]) };
      }
      return Promise.resolve(rows[i] ?? []);
    }),
  }));
  const updates: unknown[] = [];
  const update = vi.fn(() => ({
    set: vi.fn((value: unknown) => {
      updates.push(value);
      return { where: vi.fn().mockResolvedValue(undefined) };
    }),
  }));
  const deleteWhere = vi.fn().mockResolvedValue(undefined);
  const del = vi.fn(() => ({ where: deleteWhere }));
  const tx = { select, update, delete: del };
  mocks.dbAtomic.mockImplementation(async (fn: (t: unknown) => Promise<unknown>) => fn(tx));
  return { tx, updates, del, deleteWhere };
}

describe("hardDeleteVenue archive-first semantics", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auditTx.mockResolvedValue(undefined);
  });

  it("archives a venue with lead history instead of cascade-deleting leads (F-042)", async () => {
    const db = setupTx({ leads: [{ id: "lead_1" }] });

    await hardDeleteVenue("venue_1", { actor: { uid: "admin-1" } });

    expect(db.del).not.toHaveBeenCalled();
    expect(db.updates).toContainEqual(expect.objectContaining({
      status: "deleted",
      verified: false,
      deletedAt: expect.any(Date),
    }));
    expect(mocks.auditTx).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: "venue.admin.archive", metadata: expect.objectContaining({ hasLeads: true }) }),
    );
  });

  it("archives a venue with booking or review history", async () => {
    const withBooking = setupTx({ bookings: [{ id: "book_1" }] });
    await hardDeleteVenue("venue_1");
    expect(withBooking.del).not.toHaveBeenCalled();
    expect(withBooking.updates).toHaveLength(1);

    vi.clearAllMocks();
    mocks.auditTx.mockResolvedValue(undefined);
    const withReview = setupTx({ reviews: [{ id: "review_1" }] });
    await hardDeleteVenue("venue_1");
    expect(withReview.del).not.toHaveBeenCalled();
    expect(withReview.updates).toHaveLength(1);
  });

  it("physically deletes only a pristine venue with no dependent history", async () => {
    const db = setupTx({});

    await hardDeleteVenue("venue_1", { actor: { uid: "admin-1" } });

    expect(db.del).toHaveBeenCalledTimes(2);
    expect(db.updates).toHaveLength(0);
    expect(mocks.auditTx).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: "venue.admin.delete" }),
    );
  });

  it("propagates a failed physical delete so the transaction rolls back", async () => {
    const db = setupTx({});
    db.deleteWhere
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("FK_RESTRICT"));

    await expect(hardDeleteVenue("venue_1")).rejects.toThrow("FK_RESTRICT");
    expect(db.del).toHaveBeenCalledTimes(2);
  });

  it("is a no-op when the venue does not exist", async () => {
    const db = setupTx({ venue: false });
    await hardDeleteVenue("missing");
    expect(db.del).not.toHaveBeenCalled();
    expect(db.tx.update).not.toHaveBeenCalled();
  });
});
