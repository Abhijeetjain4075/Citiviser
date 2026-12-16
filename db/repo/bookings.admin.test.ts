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

import { updateBookingAmount, updateBookingStatus } from "./bookings";
import { BookingPolicyError, canAdminTransitionBooking, canEditBookingAmount } from "@/lib/bookingStateMachine";

const baseBooking = {
  id: "book_1",
  leadId: "lead_1",
  status: "utr_submitted",
  totalAmount: "50000.00",
  advanceAmount: "10000.00",
  balanceAmount: "40000.00",
  utr: "ABC123456789",
  utrSubmittedAt: new Date("2026-12-01T00:00:00Z"),
  utrVerified: false,
  utrVerifiedAt: null,
  deletedAt: null,
};

function setupTx(booking: unknown, ledgerRows: unknown[] = []) {
  const lockOrder: string[] = [];
  let selectIndex = 0;
  const select = vi.fn(() => ({
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn(() => {
      if (selectIndex++ === 0) {
        return {
          for: vi.fn(() => {
            lockOrder.push("booking");
            return Promise.resolve(booking ? [booking] : []);
          }),
        };
      }
      return {
        for: vi.fn(() => {
          lockOrder.push("ledger");
          return Promise.resolve(ledgerRows);
        }),
      };
    }),
  }));

  const updates: unknown[] = [];
  const update = vi.fn(() => ({
    set: vi.fn((value: unknown) => {
      updates.push(value);
      return { where: vi.fn().mockResolvedValue(undefined) };
    }),
  }));
  const tx = { select, update };
  mocks.dbAtomic.mockImplementation(async (fn: (t: unknown) => Promise<unknown>) => fn(tx));
  return { tx, lockOrder, updates };
}

describe("booking state machine and financial-term guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auditTx.mockResolvedValue(undefined);
  });

  it("allows only cancellation of an active booking for administrators", () => {
    expect(canAdminTransitionBooking("slot_locked", "cancelled")).toBe(true);
    expect(canAdminTransitionBooking("utr_submitted", "cancelled")).toBe(true);
    expect(canAdminTransitionBooking("confirmed", "cancelled")).toBe(true);
    expect(canAdminTransitionBooking("utr_submitted", "confirmed")).toBe(false);
    expect(canAdminTransitionBooking("slot_locked", "completed")).toBe(false);
    expect(canAdminTransitionBooking("completed", "cancelled")).toBe(false);
    expect(canAdminTransitionBooking("cancelled", "slot_locked")).toBe(false);
    expect(canAdminTransitionBooking("confirmed", "refunded")).toBe(false);
  });

  it("rejects confirmation, terminal resurrection, and missing reasons", async () => {
    setupTx({ ...baseBooking, status: "utr_submitted" });

    await expect(
      updateBookingStatus("book_1", "confirmed", { actor: { uid: "admin-1" }, reason: "override" }),
    ).rejects.toBeInstanceOf(BookingPolicyError);
    await expect(
      updateBookingStatus("book_1", "cancelled", { actor: { uid: "admin-1" }, reason: "" }),
    ).rejects.toBeInstanceOf(BookingPolicyError);

    vi.clearAllMocks();
    mocks.auditTx.mockResolvedValue(undefined);
    setupTx({ ...baseBooking, status: "completed" });
    await expect(
      updateBookingStatus("book_1", "cancelled", { actor: { uid: "admin-1" }, reason: "cleanup" }),
    ).rejects.toBeInstanceOf(BookingPolicyError);
  });

  it("cancels an active booking with audit and ledger burn inside one transaction", async () => {
    const db = setupTx({ ...baseBooking, status: "utr_submitted", utrVerified: false }, [{ utr: "ABC123456789" }]);

    await updateBookingStatus("book_1", "cancelled", { actor: { uid: "admin-1", email: "a@b.c" }, reason: "Guest requested cancellation" });

    expect(db.lockOrder).toEqual(["booking", "ledger"]);
    expect(db.updates).toContainEqual(expect.objectContaining({ status: "cancelled" }));
    expect(db.updates).toContainEqual(expect.objectContaining({ status: "rejected" }));
    expect(db.updates).toContainEqual(expect.objectContaining({ status: "cancelled" }));
    expect(mocks.auditTx).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        action: "booking.admin.status",
        metadata: expect.objectContaining({ before: "utr_submitted", after: "cancelled", reason: "Guest requested cancellation" }),
      }),
    );
  });

  it("does not rewrite a verified payment ledger when an administrator cancels a confirmed booking", async () => {
    const db = setupTx({ ...baseBooking, status: "confirmed", utrVerified: true }, [{ utr: "ABC123456789" }]);

    await updateBookingStatus("book_1", "cancelled", { actor: { uid: "admin-1" }, reason: "Manual follow-up" });

    expect(db.updates.some((u) => (u as { status?: string }).status === "rejected")).toBe(false);
    expect(db.updates).toContainEqual(expect.objectContaining({ status: "cancelled" }));
  });

  it("allows amount edits only before payment evidence exists", () => {
    expect(canEditBookingAmount({ status: "slot_locked", utr: null, utrSubmittedAt: null, utrVerified: false })).toBe(true);
    expect(canEditBookingAmount({ status: "slot_locked", utr: "", utrSubmittedAt: null, utrVerified: false })).toBe(false);
    expect(canEditBookingAmount({ status: "utr_submitted", utr: null, utrSubmittedAt: null, utrVerified: false })).toBe(false);
    expect(canEditBookingAmount({ status: "slot_locked", utr: null, utrSubmittedAt: null, utrVerified: true })).toBe(false);
    expect(canEditBookingAmount({ status: "confirmed", utr: null, utrSubmittedAt: null, utrVerified: false })).toBe(false);
  });

  it("rejects amount edits after UTR submission or ledger evidence", async () => {
    setupTx({ ...baseBooking, status: "utr_submitted" });
    await expect(
      updateBookingAmount("book_1", 60000, { actor: { uid: "admin-1" }, reason: "correction" }),
    ).rejects.toBeInstanceOf(BookingPolicyError);

    vi.clearAllMocks();
    mocks.auditTx.mockResolvedValue(undefined);
    setupTx({ ...baseBooking, status: "slot_locked", utr: null, utrSubmittedAt: null }, [{ utr: "X" }]);
    await expect(
      updateBookingAmount("book_1", 60000, { actor: { uid: "admin-1" }, reason: "correction" }),
    ).rejects.toBeInstanceOf(BookingPolicyError);
  });

  it("validates malformed, negative, and extreme amount values", async () => {
    setupTx({ ...baseBooking, status: "slot_locked", utr: null, utrSubmittedAt: null });
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, 1_000_000_001, 10.123]) {
      await expect(
        updateBookingAmount("book_1", bad, { actor: { uid: "admin-1" }, reason: "correction" }),
      ).rejects.toBeInstanceOf(BookingPolicyError);
    }
  });

  it("edits a pristine slot_locked booking with actor and before/after audit", async () => {
    const db = setupTx({ ...baseBooking, status: "slot_locked", utr: null, utrSubmittedAt: null }, []);
    await updateBookingAmount("book_1", 60000, { actor: { uid: "admin-1", email: "a@b.c" }, reason: "Agreed price correction" });

    expect(db.lockOrder).toEqual(["booking", "ledger"]);
    expect(db.updates).toContainEqual(expect.objectContaining({
      totalAmount: "60000",
      advanceAmount: "12000",
      balanceAmount: "48000",
    }));
    expect(mocks.auditTx).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        action: "booking.admin.amount",
        metadata: expect.objectContaining({
          reason: "Agreed price correction",
          after: expect.objectContaining({ totalAmount: "60000" }),
        }),
      }),
    );
  });
});
