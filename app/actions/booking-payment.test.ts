import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  dbAtomic: vi.fn(),
  dispatchNotification: vi.fn(),
  auditTx: vi.fn(),
  revalidatePath: vi.fn(),
  reportBookingRefund: vi.fn(),
  completeBookingRecord: vi.fn(),
  getDb: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireAuth: mocks.requireAuth }));
vi.mock("@/db/client", () => ({ dbAtomic: mocks.dbAtomic, getDb: mocks.getDb }));
vi.mock("@/db/repo/bookings", () => ({
  completeBooking: mocks.completeBookingRecord,
  reportBookingRefund: mocks.reportBookingRefund,
}));
vi.mock("@/db/repo/notifications", () => ({ dispatchNotification: mocks.dispatchNotification }));
vi.mock("@/lib/audit", () => ({ auditTx: mocks.auditTx }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import {
  confirmBooking,
  hostCancelBooking,
  hostReportRefund,
  submitUTR,
} from "./booking";
import { BookingPolicyError } from "@/lib/bookingStateMachine";

const guest = {
  uid: "guest-123", email: "guest@example.test", emailVerified: true,
  role: "customer", isHost: false, isAdmin: false,
};
const host = {
  uid: "host-123", email: "host@example.test", emailVerified: true,
  role: "host", isHost: true, isAdmin: false,
};

const lead = {
  id: "lead_1",
  venueId: "venue_1",
  guestUid: "guest-123",
  guestName: "Guest Example",
  guestEmail: "guest@example.test",
  guestPhone: "9876543210",
  eventDate: "2099-06-15",
  dateMode: "event",
  stayCheckIn: null,
  stayCheckOut: null,
  stayNights: null,
  timeSlot: "18:00",
  guestCount: 50,
  eventType: "Wedding",
  message: null,
  hostQuoteAmount: "100000",
  status: "quoted",
  expiresAt: new Date("2099-01-01T00:00:00Z"),
  deletedAt: null,
};

const venue = {
  id: "venue_1",
  slug: "garden-banquet",
  propertyName: "Garden Banquet",
  city: "Noida",
  coverImage: null,
  hostUpiId: "host@upi",
  ownerUid: "host-123",
  ownerEmail: "host@example.test",
  ownerName: "Host Example",
  ownerPhone: "9876543210",
  status: "published",
  deletedAt: null,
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
  utrSubmittedAt: new Date("2099-01-01T00:00:00Z"),
  utrVerified: false,
  utrVerifiedAt: null,
  utrRejectedReason: null,
  cancelledBy: null,
  refundDueAmount: null,
  refundDueReason: null,
  refundReportedAt: null,
  refundReportedAmount: null,
  advanceAmount: "20000",
  totalAmount: "100000",
  deletedAt: null,
};

/** Minimal transaction double: each select() call returns the next row batch. */
function makeTx(rows: unknown[][], options: { lockedResult?: unknown } = {}) {
  const inserts: Array<Record<string, unknown>> = [];
  const updates: Array<Record<string, unknown>> = [];
  let index = 0;

  const select = vi.fn(() => {
    const batch = rows[index++] ?? [];
    return {
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      limit: vi.fn(() => {
        if (index === 1) return Promise.resolve(batch);
        return {
          for: vi.fn(() => Promise.resolve(batch)),
        };
      }),
    };
  });
  const insert = vi.fn(() => ({
    values: vi.fn((value: Record<string, unknown>) => {
      inserts.push(value);
      return Promise.resolve(undefined);
    }),
  }));
  const update = vi.fn(() => ({
    set: vi.fn((value: Record<string, unknown>) => {
      updates.push(value);
      return { where: vi.fn().mockResolvedValue(undefined) };
    }),
  }));

  mocks.dbAtomic.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) =>
    callback({ select, insert, update, execute: vi.fn().mockResolvedValue(undefined) }));
  return { inserts, updates, options };
}

function form(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) fd.set(key, value);
  return fd;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAuth.mockResolvedValue(guest);
  mocks.dispatchNotification.mockResolvedValue(undefined);
  mocks.auditTx.mockResolvedValue(undefined);
  mocks.revalidatePath.mockReturnValue(undefined);
  mocks.reportBookingRefund.mockResolvedValue({ booking, idempotent: false });
  mocks.getDb.mockReturnValue({
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => [{ guestUid: "guest-123", venueName: "Garden Banquet" }],
        }),
      }),
    }),
  });
});

describe("UTR submission validation and replay defence", () => {
  it("rejects a forged placeholder reference before touching the database", async () => {
    const result = await submitUTR(form({ leadId: "lead_1", venueId: "venue_1", utr: "111111111111" }));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/placeholder/i);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("rejects a UTR with inner spaces or the wrong length", async () => {
    const spaced = await submitUTR(form({ leadId: "lead_1", venueId: "venue_1", utr: "ABCD 1234 5678" }));
    const short = await submitUTR(form({ leadId: "lead_1", venueId: "venue_1", utr: "ABCD1234" }));

    expect(spaced.success).toBe(false);
    expect(short.success).toBe(false);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("stores a lowercase or padded UTR in canonical form", async () => {
    const { inserts } = makeTx([[{ venueId: "venue_1" }], [venue], [lead], [], []]);

    const result = await submitUTR(form({ leadId: "lead_1", venueId: "venue_1", utr: "  abcd1234ef56 " }));

    expect(result.success).toBe(true);
    const bookingInsert = inserts.find((value) => "advanceAmount" in value);
    expect(bookingInsert?.utr).toBe("ABCD1234EF56");
    expect(bookingInsert?.utrVerified).toBe(false);
    const ledgerInsert = inserts.find((value) => "leadId" in value && !("advanceAmount" in value));
    expect(ledgerInsert?.utr).toBe("ABCD1234EF56");
  });

  it("rejects a reused UTR from the global ledger", async () => {
    const { inserts } = makeTx([[{ venueId: "venue_1" }], [venue], [lead], [], [{ utr: "ABCD1234EF56" }]]);

    const result = await submitUTR(form({ leadId: "lead_1", venueId: "venue_1", utr: "abcd1234ef56" }));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/already been used/i);
    expect(inserts).toHaveLength(0);
  });
});

describe("who may confirm payment or report a refund", () => {
  it("does not let a guest mark their own booking paid", async () => {
    const result = await confirmBooking(form({ bookingId: "book_1" }));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/verified host/i);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("does not let a host confirm a booking that belongs to another host", async () => {
    mocks.requireAuth.mockResolvedValue(host);
    const { updates } = makeTx([
      [{ venueId: "venue_1", leadId: "lead_1" }],
      [{ id: "venue_1", ownerUid: "host-123" }],
      [{ id: "lead_1" }],
      [{ ...booking, ownerUid: "other-host" }],
    ]);

    const result = await confirmBooking(form({ bookingId: "book_1", statementChecked: "true" }));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/do not own/i);
    expect(updates).toHaveLength(0);
  });

  it("does not let a guest report a refund as sent", async () => {
    const result = await hostReportRefund(form({ bookingId: "book_1", amount: "10000", note: "done" }));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/verified host/i);
    expect(mocks.reportBookingRefund).not.toHaveBeenCalled();
  });

  it("forwards a partial refund report with the host identity", async () => {
    mocks.requireAuth.mockResolvedValue(host);

    const result = await hostReportRefund(form({ bookingId: "book_1", amount: "5000", note: "part now, rest later" }));

    expect(result.success).toBe(true);
    expect(mocks.reportBookingRefund).toHaveBeenCalledWith(
      "book_1",
      5000,
      expect.objectContaining({
        actor: expect.objectContaining({ uid: "host-123" }),
        note: "part now, rest later",
      }),
    );
    const guestNotice = mocks.dispatchNotification.mock.calls
      .map(([notice]) => notice as { title: string; message: string })
      .find((notice) => notice.title === "Host reports a refund sent");
    expect(guestNotice?.message).toMatch(/has not verified/i);
  });

  it("refuses a refund note that looks like personal or payment data", async () => {
    mocks.requireAuth.mockResolvedValue(host);

    for (const note of ["call me on 9876543210", "guest mail rahul@example.com", "account 123456789012"]) {
      const result = await hostReportRefund(form({ bookingId: "book_1", amount: "5000", note }));
      expect(result.success).toBe(false);
      expect(result.error).toMatch(/remove/i);
    }
    expect(mocks.reportBookingRefund).not.toHaveBeenCalled();
  });

  it("surfaces a refusal when the refund reporter is not the booking host", async () => {
    mocks.requireAuth.mockResolvedValue(host);
    mocks.reportBookingRefund.mockRejectedValue(new BookingPolicyError("Only the host of this booking can report a refund."));

    const result = await hostReportRefund(form({ bookingId: "book_1", amount: "5000" }));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/only the host/i);
  });
});

describe("host cancellation obligations", () => {
  it("records the full confirmed advance as refund due and gives the dispute path", async () => {
    mocks.requireAuth.mockResolvedValue(host);
    const { updates } = makeTx([
      [{ venueId: "venue_1", leadId: "lead_1" }],
      [{ id: "venue_1", ownerUid: "host-123" }],
      [{ id: "lead_1" }],
      [{ ...booking, status: "confirmed", utrVerified: true }],
    ]);

    const result = await hostCancelBooking(form({ bookingId: "book_1", reason: "Double booked" }));

    expect(result.success).toBe(true);
    expect(result.data?.refundDueAmount).toBe(20000);
    const cancelUpdate = updates.find((value) => value.status === "cancelled");
    expect(cancelUpdate).toMatchObject({
      cancelledBy: "host",
      refundDueAmount: "20000.00",
      refundDueReason: "host_cancel_full",
    });
    expect(cancelUpdate).not.toHaveProperty("refundReportedAt");
    const guestNotice = mocks.dispatchNotification.mock.calls
      .map(([notice]) => notice as { uid: string; message: string })
      .find((notice) => notice.uid === "guest-123");
    expect(guestNotice?.message).toMatch(/host has not reported sending it/i);
  });

  it("refuses a host cancellation after the event has started", async () => {
    mocks.requireAuth.mockResolvedValue(host);
    const { updates } = makeTx([
      [{ venueId: "venue_1", leadId: "lead_1" }],
      [{ id: "venue_1", ownerUid: "host-123" }],
      [{ id: "lead_1" }],
      [{ ...booking, status: "confirmed", utrVerified: true, eventDate: "2020-01-01" }],
    ]);

    const result = await hostCancelBooking(form({ bookingId: "book_1", reason: "Too late" }));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/already started/i);
    expect(updates).toHaveLength(0);
  });

  it("does not let a guest cancel a booking through the host action", async () => {
    const result = await hostCancelBooking(form({ bookingId: "book_1", reason: "Guest tries" }));

    expect(result.success).toBe(false);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });
});
