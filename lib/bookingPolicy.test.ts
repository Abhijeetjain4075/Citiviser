import { describe, expect, it } from "vitest";
import {
  eventEpochForRefund,
  guestCancellationRefundAmount,
  indiaLocalDateTimeToEpoch,
  validateStayDateRange,
} from "@/lib/bookingPolicy";

describe("India-local booking time policy", () => {
  it("converts local midnight to UTC without relying on the server timezone", () => {
    expect(indiaLocalDateTimeToEpoch("2026-10-10", "00:00")).toBe(Date.UTC(2026, 9, 9, 18, 30));
  });

  it("rejects invalid dates and times, including impossible calendar days", () => {
    expect(indiaLocalDateTimeToEpoch("2026-02-29", "12:00")).toBeNull();
    expect(indiaLocalDateTimeToEpoch("2024-02-29", "24:00")).toBeNull();
    expect(indiaLocalDateTimeToEpoch("10-10-2026", "12:00")).toBeNull();
  });

  it("uses 23:59 India time when no booking time is recorded", () => {
    expect(eventEpochForRefund("2026-10-10", null)).toBe(indiaLocalDateTimeToEpoch("2026-10-10", "23:59"));
    expect(eventEpochForRefund("2026-10-10", "TBD")).toBe(indiaLocalDateTimeToEpoch("2026-10-10", "23:59"));
    expect(eventEpochForRefund("2026-10-10", "not-a-time")).toBe(indiaLocalDateTimeToEpoch("2026-10-10", "23:59"));
  });

  it("applies 50% refund at and above 72 hours, 25% from 24 to under 72, and 0% under 24", () => {
    const eventMs = indiaLocalDateTimeToEpoch("2026-10-10", "17:30")!;
    const amount = 1_001;
    expect(guestCancellationRefundAmount(amount, "2026-10-10", "17:30", eventMs - 72 * 3_600_000)).toBe(501);
    expect(guestCancellationRefundAmount(amount, "2026-10-10", "17:30", eventMs - 71 * 3_600_000 - 59 * 60_000)).toBe(250);
    expect(guestCancellationRefundAmount(amount, "2026-10-10", "17:30", eventMs - 24 * 3_600_000)).toBe(250);
    expect(guestCancellationRefundAmount(amount, "2026-10-10", "17:30", eventMs - 23 * 3_600_000 - 59 * 60_000)).toBe(0);
  });

  it("returns null rather than inventing a refund for invalid stored dates", () => {
    expect(guestCancellationRefundAmount(1_000, "2026-02-30", "TBD", Date.now())).toBeNull();
  });
});


describe("stay date-range policy", () => {
  it("requires a checkout date for stays", () => {
    expect(validateStayDateRange("2026-12-20", null)).toBe("Choose a checkout date for this stay.");
  });

  it("accepts a valid multi-night range with an exclusive checkout", () => {
    expect(validateStayDateRange("2026-12-20", "2026-12-23")).toBeNull();
  });

  it("rejects same-day and reversed ranges", () => {
    expect(validateStayDateRange("2026-12-20", "2026-12-20")).toBe("Checkout must be after check-in.");
    expect(validateStayDateRange("2026-12-22", "2026-12-20")).toBe("Checkout must be after check-in.");
  });

  it("rejects impossible calendar dates", () => {
    expect(validateStayDateRange("2026-12-20", "2026-02-30")).toBe("Choose a valid checkout date.");
    expect(validateStayDateRange("2026-02-30", "2026-12-21")).toBe("Choose a valid check-in date.");
  });
});
