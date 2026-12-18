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
import { bookings as bookingsTable, leads as leadsTable, utrLedger as utrLedgerTable, venues as venuesTable } from "../schema";
import { BookingPolicyError, canAdminTransitionBooking, canEditBookingAmount } from "@/lib/bookingStateMachine";

const baseBooking = {
  id: "book_1",
  venueId: "venue_1",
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

function setupTx(
  booking: unknown,
  ledgerRows: unknown[] = [],
  activeBookings: unknown[] = [],
  pointerOverride?: { venueId?: string; leadId?: string | null },
) {
  const lockOrder: string[] = [];
  let bookingSelectIndex = 0;

  const select = vi.fn(() => {
    let table: unknown = null;
    let bookingQueryIndex = -1;

    const makeResult = (result: unknown[], lockName: string | null) => {
      const promise = Promise.resolve(result);
      return {
        for: vi.fn((mode: string) => {
          expect(mode).toBe("update");
          expect(lockName).not.toBeNull();
          if (lockName) lockOrder.push(lockName);
          return promise;
        }),
        then: (resolve: (value: unknown[]) => unknown, reject: (reason: unknown) => unknown) => {
          expect(lockName).toBeNull();
          return promise.then(resolve, reject);
        },
      };
    };

    const resolveRows = (): { rows: unknown[]; lockName: string | null } => {
      if (table === venuesTable) {
        return { rows: booking ? [{ id: "venue_1" }] : [], lockName: "venue" };
      }
      if (table === leadsTable) {
        const leadId = (booking as { leadId?: string } | null)?.leadId;
        return { rows: leadId ? [{ id: leadId }] : [], lockName: "lead" };
      }
      if (table === utrLedgerTable) {
        return { rows: ledgerRows, lockName: "ledger" };
      }
      if (table === bookingsTable) {
        if (bookingQueryIndex === 0) {
          const b = booking as { venueId?: string; leadId?: string } | null;
          return {
            rows: b
              ? [{
                  venueId: pointerOverride?.venueId ?? b.venueId ?? "venue_1",
                  leadId: pointerOverride && "leadId" in pointerOverride ? pointerOverride.leadId : b.leadId ?? null,
                }]
              : [],
            lockName: null,
          };
        }
        if (bookingQueryIndex === 1) {
          return { rows: booking ? [booking] : [], lockName: "booking" };
        }
        return { rows: activeBookings, lockName: null };
      }
      return { rows: [], lockName: null };
    };

    const builder = {
      from: vi.fn((t: unknown) => {
        table = t;
        if (t === bookingsTable) bookingQueryIndex = bookingSelectIndex++;
        return builder;
      }),
      where: vi.fn(() => builder),
      limit: vi.fn(() => {
        const { rows, lockName } = resolveRows();
        return makeResult(rows, lockName);
      }),
      for: vi.fn((mode: string) => {
        const { rows, lockName } = resolveRows();
        expect(mode).toBe("update");
        expect(lockName).not.toBeNull();
        if (lockName) lockOrder.push(lockName);
        return Promise.resolve(rows);
      }),
    };
    return builder;
  });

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

    expect(db.lockOrder).toEqual(["venue", "lead", "booking", "ledger"]);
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

    expect(db.lockOrder).toEqual(["venue", "lead", "booking"]);
    expect(db.updates.some((u) => (u as { status?: string }).status === "rejected")).toBe(false);
    expect(db.updates).toContainEqual(expect.objectContaining({ status: "cancelled" }));
  });

  it("does not reconcile the lead when another active booking remains", async () => {
    const db = setupTx(
      { ...baseBooking, status: "utr_submitted", utrVerified: false },
      [{ utr: "ABC123456789" }],
      [{ id: "book_2" }],
    );

    await updateBookingStatus("book_1", "cancelled", { actor: { uid: "admin-1" }, reason: "Duplicate booking cleanup" });

    // Booking + ledger updates only; the shared lead must stay untouched.
    expect(db.updates).toHaveLength(2);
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

    expect(db.lockOrder).toEqual(["venue", "lead", "booking", "ledger"]);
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

  it("rejects and does not mutate when the booking pointers change before the booking lock", async () => {
    const db = setupTx(
      { ...baseBooking, venueId: "venue_1", status: "utr_submitted" },
      [],
      [],
      { venueId: "venue_changed" },
    );

    await expect(
      updateBookingStatus("book_1", "cancelled", { actor: { uid: "admin-1" }, reason: "Pointer race" }),
    ).rejects.toBeInstanceOf(BookingPolicyError);
    expect(db.updates).toHaveLength(0);
  });
});
