import { describe, expect, it } from "vitest";
import {
  bookingStartEpoch,
  bookingStatusLabel,
  canGuestCancel,
  canHostCancel,
  canReportRefund,
  derivePaymentState,
  deriveRefundState,
  guestRefundDue,
  hostCancellationRefundDue,
  refundLineApplies,
} from "./paymentState";
import { indiaLocalDateTimeToEpoch } from "./bookingPolicy";

const HOUR = 60 * 60 * 1000;
const eventStart = indiaLocalDateTimeToEpoch("2026-12-31", "18:00")!;

describe("payment evidence state", () => {
  const base = {
    status: "utr_submitted",
    utr: "ABCD12345678",
    utrSubmittedAt: new Date("2026-12-01T00:00:00Z"),
    utrVerified: false,
    eventDate: "2026-12-31",
    timeSlot: "18:00",
  };

  it("shows a guest submission as unconfirmed, never as paid", () => {
    expect(derivePaymentState(base, Date.parse("2026-12-01T01:00:00Z"))).toBe("utr_submitted");
  });

  it("shows the host confirmation state only when utrVerified is true", () => {
    expect(derivePaymentState({ ...base, status: "confirmed", utrVerified: true }, Date.now()))
      .toBe("payment_confirmed_by_host");
  });

  it("flags a missing host response after 48 hours", () => {
    const submitted = new Date("2026-12-01T00:00:00Z").getTime();
    expect(derivePaymentState(base, submitted + 47 * HOUR)).toBe("utr_submitted");
    expect(derivePaymentState(base, submitted + 48 * HOUR)).toBe("host_verification_overdue");
  });

  it("does not call a cancelled unpaid booking paid", () => {
    expect(derivePaymentState({ ...base, status: "cancelled" }, Date.now())).toBe("payment_not_confirmed");
    expect(derivePaymentState({ ...base, status: "cancelled", utrVerified: true }, Date.now()))
      .toBe("payment_confirmed_then_cancelled");
  });
});

describe("refund state separates due from reported", () => {
  it("reports a due amount with no refund claim", () => {
    const state = deriveRefundState({
      status: "cancelled",
      utrVerified: true,
      refundDueAmount: "5000.00",
      refundDueReason: "guest_cancel_50",
    });
    expect(state.state).toBe("refund_due");
    expect(state.reportedAmount).toBeNull();
  });

  it("shows a host report only with a stored amount and time", () => {
    const state = deriveRefundState({
      status: "cancelled",
      utrVerified: true,
      refundDueAmount: "5000.00",
      refundReportedAmount: "5000.00",
      refundReportedAt: new Date("2026-12-10T00:00:00Z"),
    });
    expect(state.state).toBe("refund_reported_by_host");
    expect(state.partial).toBe(false);
    expect(bookingStatusLabel({
      status: "cancelled",
      eventDate: "2026-12-31",
      utrVerified: true,
      refundDueAmount: "5000.00",
      refundReportedAmount: "5000.00",
      refundReportedAt: new Date(),
    })).toBe("Refund reported by host");
  });

  it("marks a smaller reported amount as a partial refund", () => {
    const state = deriveRefundState({
      status: "cancelled",
      utrVerified: true,
      refundDueAmount: "5000.00",
      refundReportedAmount: "2000.00",
      refundReportedAt: new Date(),
    });
    expect(state.state).toBe("refund_reported_by_host");
    expect(state.partial).toBe(true);
  });

  it("never labels the legacy refunded status as plain Refunded", () => {
    const state = deriveRefundState({ status: "refunded", utrVerified: true, refundDueAmount: "1000" });
    expect(state.state).toBe("refund_due");
    expect(bookingStatusLabel({ status: "refunded", eventDate: "2026-12-31", utrVerified: true, refundDueAmount: "1000" }))
      .toBe("Cancelled — refund due from host");
  });

  it("shows a legacy refund_amount record as an unverified past admin note", () => {
    const booking = {
      status: "refunded",
      utrVerified: true,
      refundAmount: "5000.00",
      refundedAt: new Date("2026-12-20T00:00:00Z"),
    };
    const state = deriveRefundState(booking);
    expect(state.state).toBe("legacy_admin_record");
    expect(state.legacyAmount).toBe(5000);
    expect(bookingStatusLabel({ ...booking, eventDate: "2026-12-31" })).toBe("Cancelled — unverified past admin note");
    // There is no host evidence, so no refund report may be offered.
    expect(canReportRefund(state)).toBe(false);
  });

  it("never offers a zero-rupee refund report", () => {
    const state = deriveRefundState({
      status: "cancelled",
      utrVerified: true,
      refundDueAmount: "0.00",
      refundDueReason: "guest_cancel_0",
    });
    expect(state.state).toBe("no_refund_due");
    expect(canReportRefund(state)).toBe(false);
    expect(canReportRefund(deriveRefundState({
      status: "cancelled",
      utrVerified: true,
      refundDueAmount: "5000.00",
    }))).toBe(true);
  });

  it("puts a refund line only on cancelled or legacy refunded bookings", () => {
    expect(refundLineApplies("cancelled")).toBe(true);
    expect(refundLineApplies("refunded")).toBe(true);
    for (const status of ["confirmed", "completed", "utr_submitted", "slot_locked"]) {
      expect(refundLineApplies(status)).toBe(false);
    }
  });
});

describe("guest refund tiers at exact boundaries", () => {
  it("pays 50% at exactly 72 hours and 25% one millisecond later", () => {
    expect(guestRefundDue(1000, eventStart, eventStart - 72 * HOUR)).toEqual({ amount: 500, reason: "guest_cancel_50" });
    expect(guestRefundDue(1000, eventStart, eventStart - 72 * HOUR + 1)?.amount).toBe(250);
  });

  it("pays 25% at exactly 24 hours and 0 after", () => {
    expect(guestRefundDue(1000, eventStart, eventStart - 24 * HOUR)).toEqual({ amount: 250, reason: "guest_cancel_25" });
    expect(guestRefundDue(1000, eventStart, eventStart - 24 * HOUR + 1)).toEqual({ amount: 0, reason: "guest_cancel_0" });
  });

  it("rounds a percentage to the nearest rupee", () => {
    expect(guestRefundDue(1001, eventStart, eventStart - 72 * HOUR)?.amount).toBe(501);
    expect(guestRefundDue(1001, eventStart, eventStart - 24 * HOUR)?.amount).toBe(250);
  });

  it("refuses a self-service calculation once the start has passed", () => {
    expect(guestRefundDue(1000, eventStart, eventStart)).toBeNull();
    expect(guestRefundDue(1000, eventStart, eventStart + 1)).toBeNull();
  });

  it("treats a full advance as the host-cancellation obligation", () => {
    expect(hostCancellationRefundDue(20000)).toBe(20000);
  });
});

describe("cancellation deadlines on the Indian calendar", () => {
  it("uses 23:59 IST for an event without an agreed time", () => {
    expect(bookingStartEpoch({ eventDate: "2026-12-31", timeSlot: "TBD" }))
      .toBe(indiaLocalDateTimeToEpoch("2026-12-31", "23:59"));
  });

  it("uses 00:00 IST on the check-in day for a stay", () => {
    expect(bookingStartEpoch({ eventDate: "2027-01-12", checkoutDate: "2027-01-15", timeSlot: "14:00" }))
      .toBe(indiaLocalDateTimeToEpoch("2027-01-12", "00:00"));
  });

  it("is timezone-safe at the IST midnight boundary", () => {
    const start = indiaLocalDateTimeToEpoch("2026-12-31", "00:00")!;
    // 23:59:59 UTC on 30 Dec is 05:29:59 IST on 31 Dec: past the start.
    expect(canGuestCancel({ status: "confirmed", eventDate: "2026-12-31", timeSlot: "00:00" }, start - 1).allowed).toBe(true);
    expect(canGuestCancel({ status: "confirmed", eventDate: "2026-12-31", timeSlot: "00:00" }, start).allowed).toBe(false);
  });

  it("closes guest cancellation after the start and keeps it open before", () => {
    const before = eventStart - HOUR;
    expect(canGuestCancel({ status: "confirmed", eventDate: "2026-12-31", timeSlot: "18:00" }, before).allowed).toBe(true);
    expect(canGuestCancel({ status: "confirmed", eventDate: "2026-12-31", timeSlot: "18:00" }, eventStart))
      .toEqual({ allowed: false, reason: "event_started" });
  });

  it("allows a host to cancel only a confirmed booking before the start", () => {
    expect(canHostCancel({ status: "confirmed", eventDate: "2026-12-31", timeSlot: "18:00" }, eventStart - 1).allowed).toBe(true);
    expect(canHostCancel({ status: "utr_submitted", eventDate: "2026-12-31", timeSlot: "18:00" }, eventStart - 1).allowed).toBe(false);
    expect(canHostCancel({ status: "confirmed", eventDate: "2026-12-31", timeSlot: "18:00" }, eventStart).allowed).toBe(false);
  });
});
