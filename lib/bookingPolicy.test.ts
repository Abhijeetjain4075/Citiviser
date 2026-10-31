import { describe, expect, it } from "vitest";
import {
  earliestBookableDateIST,
  eventEpochForRefund,
  guestCancellationRefundAmount,
  indiaLocalDateTimeToEpoch,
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

  it("uses one 24-hour minimum date for date-only bookings in India time", () => {
    // 09:00 IST on 30 October; midnight on 31 October is only 15 hours away.
    expect(earliestBookableDateIST(Date.UTC(2026, 9, 30, 3, 30))).toBe("2026-11-01");
    // Exactly 00:00 IST: next-day midnight is exactly 24 hours away.
    expect(earliestBookableDateIST(Date.UTC(2026, 9, 29, 18, 30))).toBe("2026-10-31");
    // 23:59 IST still requires midnight after the next calendar day.
    expect(earliestBookableDateIST(Date.UTC(2026, 9, 30, 18, 29))).toBe("2026-11-01");
  });

  it("rejects invalid clock input for the minimum-date calculation", () => {
    expect(() => earliestBookableDateIST(Number.NaN)).toThrow("finite timestamp");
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
