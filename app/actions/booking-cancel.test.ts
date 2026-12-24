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
  hostPhone: "9876543210",
  status: "utr_submitted",
  utr: "ABCD12345678",
  utrVerified: true,
  utrVerifiedAt: new Date("2099-01-01T00:00:00Z"),
  utrRejectedReason: null,
  cancelledBy: null,
  cancelIdempotencyKey: null,
  refundAmount: null,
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
    set: vi.fn(() => ({ where: vi.fn().mockResolvedValue(undefined) })),
  }));
  const execute = vi.fn().mockResolvedValue(undefined);

  mocks.dbAtomic.mockImplementation(async (callback: (transaction: unknown) => Promise<unknown>) =>
    callback({ select, update, execute }));
}

function cancelForm(idempotencyKey?: string) {
  const form = new FormData();
  form.set("bookingId", booking.id);
  if (idempotencyKey) form.set("idempotencyKey", idempotencyKey);
  return form;
}

describe("guest cancellation idempotency", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuth.mockResolvedValue(caller);
    mocks.dispatchNotification.mockResolvedValue(undefined);
    mocks.auditTx.mockResolvedValue(undefined);
    mocks.revalidatePath.mockReturnValue(undefined);
  });

  it("returns the original result when the same key is retried", async () => {
    setup({
      ...booking,
      status: "cancelled",
      cancelledBy: "guest",
      cancelIdempotencyKey: "cancel-key-0001",
      refundAmount: "5000.00",
    });

    const result = await cancelBooking(cancelForm("cancel-key-0001"));

    expect(result.success).toBe(true);
    expect(result.data?.refundAmount).toBe(5000);
    expect(result.data?.paymentVerified).toBe(true);
    expect(mocks.dispatchNotification).not.toHaveBeenCalled();
    expect(mocks.auditTx).not.toHaveBeenCalled();
  });

  it("rejects a different key on an already cancelled booking", async () => {
    setup({
      ...booking,
      status: "cancelled",
      cancelledBy: "guest",
      cancelIdempotencyKey: "cancel-key-0001",
      refundAmount: "5000.00",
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
      utrRejectedReason: "Host rejected: not in statement",
    });

    const result = await cancelBooking(cancelForm("cancel-key-0003"));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/cannot cancel/i);
  });

  it("requires a retry key before touching the database", async () => {
    const result = await cancelBooking(cancelForm());

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/cancellation key/i);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });
});
