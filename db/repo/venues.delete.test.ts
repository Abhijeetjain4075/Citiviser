import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getDb: vi.fn(),
  dbAtomic: vi.fn(),
}));

vi.mock("../client", () => ({
  getDb: mocks.getDb,
  dbAtomic: mocks.dbAtomic,
}));

import { hardDeleteVenue } from "./venues";

describe("hardDeleteVenue atomicity", () => {
  beforeEach(() => vi.clearAllMocks());

  it("runs the review and venue deletes in one transaction", async () => {
    const deleteWhere = vi.fn().mockResolvedValue(undefined);
    const del = vi.fn(() => ({ where: deleteWhere }));
    mocks.dbAtomic.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => fn({ delete: del }));

    await hardDeleteVenue("venue_1");

    expect(mocks.getDb).not.toHaveBeenCalled();
    expect(mocks.dbAtomic).toHaveBeenCalledTimes(1);
    expect(del).toHaveBeenCalledTimes(2);
  });

  it("propagates a blocked venue delete so the transaction rolls back", async () => {
    const deleteWhere = vi.fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("FK_RESTRICT"));
    const del = vi.fn(() => ({ where: deleteWhere }));
    mocks.dbAtomic.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => fn({ delete: del }));

    await expect(hardDeleteVenue("venue_1")).rejects.toThrow("FK_RESTRICT");
    expect(del).toHaveBeenCalledTimes(2);
  });
});
