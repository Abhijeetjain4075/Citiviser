import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  dbAtomic: vi.fn(),
  dispatchNotification: vi.fn(),
  auditTx: vi.fn(),
  revalidatePath: vi.fn(),
  getDb: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireAuth: mocks.requireAuth }));
vi.mock("@/db/client", () => ({ dbAtomic: mocks.dbAtomic, getDb: mocks.getDb }));
vi.mock("@/db/repo/notifications", () => ({ dispatchNotification: mocks.dispatchNotification }));
vi.mock("@/lib/audit", () => ({ auditTx: mocks.auditTx }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import { cancelBooking } from "./booking";

const caller = {
  uid: "guest-123",
  email: "guest@example.test",
  emailVerified: true,
  role: "customer",
  isHost: false,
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
  checkoutDate: null,
  timeSlot: "18:00",
  hostPhone: "9876543210",
  status: "utr_submitted",
  utr: "ABCD12345678",
  utrVerified: true,
  utrVerifiedAt: new Date("2099-01-01T00:00:00Z"),
  utrRejectedReason: null,
  cancelledBy: null,
  cancelIdempotencyKey: null,
  refundAmount: null,
  refundDueAmount: null,
  refundDueReason: null,
  refundReportedAt: null,
  refundReportedAmount: null,
  advanceAmount: "20000",
  deletedAt: null,
};

function setup(bookingRow: unknown) {
  const rows = [
    [{ venueId: booking.venueId, leadId: booking.leadId }],
    [{ id: booking.venueId }],
    [{ id: booking.leadId }],
    bookingRow ? [bookingRow] : [],
  ];
  const updates: Array<Record<string, unknown>> = [];
  let index = 0;

  const select = vi.fn(() => {
    const queryIndex = index++;
    const resultRows = rows[queryIndex] ?? [];
    return {
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      limit: vi.fn(() => queryIndex === 0
        ? Promise.resolve(resultRows)
        : { for: vi.fn().mockResolvedValue(resultRows) }),
    };
  });

  const update = vi.fn(() => ({
    set: vi.fn((value: Record<string, unknown>) => {
      updates.push(value);
      return { where: vi.fn().mockResolvedValue(undefined) };
    }),
  }));
  const execute = vi.fn().mockResolvedValue(undefined);

  mocks.dbAtomic.mockImplementation(async (callback: (transaction: unknown) => Promise<unknown>) =>
    callback({ select, update, execute }));
  return { updates };
}

function cancelForm(idempotencyKey?: string) {
  const form = new FormData();
  form.set("bookingId", booking.id);
  if (idempotencyKey) form.set("idempotencyKey", idempotencyKey);
  return form;
}

describe("guest cancellation: payment state and refund evidence", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuth.mockResolvedValue(caller);
    mocks.dispatchNotification.mockResolvedValue(undefined);
    mocks.auditTx.mockResolvedValue(undefined);
    mocks.revalidatePath.mockReturnValue(undefined);
  });

  it("returns the original stored due amount when the same key is retried", async () => {
    setup({
      ...booking,
      status: "cancelled",
      cancelledBy: "guest",
      cancelIdempotencyKey: "cancel-key-0001",
      refundDueAmount: "10000.00",
      refundDueReason: "guest_cancel_50",
    });

    const result = await cancelBooking(cancelForm("cancel-key-0001"));

    expect(result.success).toBe(true);
    expect(result.data?.refundDueAmount).toBe(10000);
    expect(result.data?.refundDueReason).toBe("guest_cancel_50");
    expect(result.data?.paymentVerified).toBe(true);
    expect(mocks.dispatchNotification).not.toHaveBeenCalled();
    expect(mocks.auditTx).not.toHaveBeenCalled();
  });

  it("records a policy refund DUE, never a refund sent", async () => {
    const { updates } = setup(booking);

    const result = await cancelBooking(cancelForm("cancel-key-0004"));

    expect(result.success).toBe(true);
    expect(result.data?.refundDueAmount).toBe(10000);
    const cancelUpdate = updates.find((value) => value.status === "cancelled");
    expect(cancelUpdate).toBeDefined();
    expect(cancelUpdate).toMatchObject({ refundDueAmount: "10000.00", refundDueReason: "guest_cancel_50" });
    expect(cancelUpdate).not.toHaveProperty("refundAmount");
    expect(cancelUpdate).not.toHaveProperty("refundReportedAt");
    const guestNotice = mocks.dispatchNotification.mock.calls
      .map(([notice]) => notice as { uid: string; message: string })
      .find((notice) => notice.uid === booking.guestUid);
    expect(guestNotice?.message).toMatch(/has not reported sending it/i);
  });

  it("records zero due and no refund claim when the host never confirmed the payment", async () => {
    const { updates } = setup({ ...booking, utrVerified: false, utrVerifiedAt: null });

    const result = await cancelBooking(cancelForm("cancel-key-0005"));

    expect(result.success).toBe(true);
    expect(result.data?.refundDueAmount).toBe(0);
    expect(result.data?.refundDueReason).toBe("guest_cancel_unpaid");
    expect(updates.find((value) => value.status === "cancelled"))
      .toMatchObject({ refundDueAmount: "0.00", refundDueReason: "guest_cancel_unpaid" });
  });

  it("refuses cancellation after the event has started", async () => {
    const { updates } = setup({ ...booking, eventDate: "2020-01-01" });

    const result = await cancelBooking(cancelForm("cancel-key-0006"));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/already started/i);
    expect(updates).toHaveLength(0);
  });

  it("rejects a different key on an already cancelled booking", async () => {
    setup({
      ...booking,
      status: "cancelled",
      cancelledBy: "guest",
      cancelIdempotencyKey: "cancel-key-0001",
      refundDueAmount: "5000.00",
    });

    const result = await cancelBooking(cancelForm("cancel-key-0002"));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/cannot cancel/i);
  });

  it("does not treat a host cancellation as a guest replay", async () => {
    setup({
      ...booking,
      status: "cancelled",
      cancelledBy: "host",
      cancelIdempotencyKey: null,
      utrRejectedReason: "Host cancelled: double booked",
    });

    const result = await cancelBooking(cancelForm("cancel-key-0003"));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/cannot cancel/i);
  });

  it("does not let another guest cancel the booking", async () => {
    setup({ ...booking, guestUid: "someone-else" });

    const result = await cancelBooking(cancelForm("cancel-key-0007"));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/unauthorised/i);
  });

  it("requires a retry key before touching the database", async () => {
    const result = await cancelBooking(cancelForm());

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/cancellation key/i);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });
});
