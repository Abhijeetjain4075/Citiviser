import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  dbAtomic: vi.fn(),
  dispatchNotification: vi.fn(),
  auditTx: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireAuth: mocks.requireAuth }));
vi.mock("@/db/client", () => ({ dbAtomic: mocks.dbAtomic }));
vi.mock("@/db/repo/notifications", () => ({ dispatchNotification: mocks.dispatchNotification }));
vi.mock("@/lib/audit", () => ({ auditTx: mocks.auditTx }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import { confirmBooking, hostRejectBooking } from "./booking";

const caller = {
  uid: "host-123",
  email: "host@example.test",
  emailVerified: true,
  role: "host",
  isHost: true,
  isAdmin: false,
};

const booking = {
  id: "book_1",
  venueId: "venue_1",
  leadId: "lead_1",
  ownerUid: "host-123",
  guestUid: "guest-123",
  venueName: "Garden Banquet",
  guestName: "Guest Example",
  eventDate: "2099-06-15",
  status: "utr_submitted",
  utr: "ABCD12345678",
  utrVerified: false,
  utrVerifiedAt: null,
  utrRejectedReason: null,
  deletedAt: null,
};

function setup(bookingRow: unknown, venueOwnerUid: string | null = "host-123") {
  const lockOrder: number[] = [];
  const updates: unknown[] = [];
  const rows = [
    [{ venueId: booking.venueId, leadId: booking.leadId }],
    [{ id: booking.venueId, ownerUid: venueOwnerUid }],
    [{ id: booking.leadId }],
    bookingRow ? [bookingRow] : [],
  ];
  let index = 0;

  const select = vi.fn(() => {
    const queryIndex = index++;
    const resultRows = rows[queryIndex] ?? [];
    const lock = vi.fn((mode: string) => {
      expect(mode).toBe("update");
      lockOrder.push(queryIndex);
      return Promise.resolve(resultRows);
    });
    return {
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      limit: vi.fn(() => queryIndex === 0 ? Promise.resolve(resultRows) : { for: lock }),
    };
  });

  const update = vi.fn(() => ({
    set: vi.fn((value: unknown) => {
      updates.push(value);
      return { where: vi.fn().mockResolvedValue(undefined) };
    }),
  }));

  const tx = { select, update, execute: vi.fn().mockResolvedValue(undefined) };
  mocks.dbAtomic.mockImplementation(async (callback: (transaction: unknown) => Promise<unknown>) => callback(tx));
  return { lockOrder, updates };
}

function bookingForm(reason?: string, statementChecked = true) {
  const form = new FormData();
  form.set("bookingId", booking.id);
  form.set("statementChecked", statementChecked ? "true" : "false");
  if (reason) form.set("reason", reason);
  return form;
}

describe("host confirmation idempotency and ownership freshness", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuth.mockResolvedValue(caller);
    mocks.dispatchNotification.mockResolvedValue(undefined);
    mocks.auditTx.mockResolvedValue(undefined);
    mocks.revalidatePath.mockReturnValue(undefined);
  });

  it("confirms an unverified UTR submission once", async () => {
    const { lockOrder, updates } = setup(booking);

    const result = await confirmBooking(bookingForm());

    expect(result.success).toBe(true);
    expect(lockOrder).toEqual([1, 2, 3]);
    expect(updates).toContainEqual(expect.objectContaining({
      status: "confirmed",
      utrVerified: true,
    }));
    expect(mocks.auditTx).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: "booking.confirm" }),
    );
  });

  it("returns success on a duplicate confirmation without a second write", async () => {
    const { updates } = setup({ ...booking, status: "confirmed", utrVerified: true });

    const result = await confirmBooking(bookingForm());

    expect(result.success).toBe(true);
    expect(updates).toHaveLength(0);
    expect(mocks.auditTx).not.toHaveBeenCalled();
    expect(mocks.dispatchNotification).not.toHaveBeenCalled();
  });

  it("refuses confirmation without the host bank-statement attestation", async () => {
    setup(booking);

    const result = await confirmBooking(bookingForm(undefined, false));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/bank statement/i);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("refuses confirmation when a claim changed the live venue owner", async () => {
    const { updates } = setup(booking, "new-owner");

    const result = await confirmBooking(bookingForm());

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/ownership changed/i);
    expect(updates).toHaveLength(0);
  });

  it("treats an identical host rejection retry as success", async () => {
    const { updates } = setup({
      ...booking,
      status: "cancelled",
      cancelledBy: "host",
      utrRejectedReason: "Host rejected: wrong bank reference",
    });

    const result = await hostRejectBooking(bookingForm("wrong bank reference"));

    expect(result.success).toBe(true);
    expect(updates).toHaveLength(0);
    expect(mocks.auditTx).not.toHaveBeenCalled();
    expect(mocks.dispatchNotification).not.toHaveBeenCalled();
  });

  it("does not treat a guest cancellation with the same text as a host retry", async () => {
    const { updates } = setup({
      ...booking,
      status: "cancelled",
      cancelledBy: "guest",
      utrRejectedReason: "Host rejected: wrong bank reference",
    });

    const result = await hostRejectBooking(bookingForm("wrong bank reference"));

    expect(result.success).toBe(false);
    expect(updates).toHaveLength(0);
  });

  it("returns the lead to quoted with a fresh window after a rejection", async () => {
    const { updates } = setup(booking);
    const before = Date.now();

    const result = await hostRejectBooking(bookingForm("wrong bank reference"));

    expect(result.success).toBe(true);
    expect(updates).toContainEqual(expect.objectContaining({ status: "cancelled", cancelledBy: "host" }));
    const leadUpdate = updates.find(
      (value): value is { status: string; expiresAt: Date } =>
        typeof value === "object" && value !== null
        && (value as { status?: string }).status === "quoted",
    );
    expect(leadUpdate).toBeDefined();
    expect(leadUpdate!.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 47 * 60 * 60 * 1000);
  });
});
