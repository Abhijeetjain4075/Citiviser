import { describe, expect, it } from "vitest";
import {
  STAY_MAX_NIGHTS,
  addCalendarDays,
  computeStayQuote,
  formatLeadDates,
  formatStayRange,
  nightsBetween,
  parseCalendarDate,
  quoteExpiryForStay,
  rangesOverlap,
  validateStayRange,
} from "@/lib/stayBooking";
import { QUOTE_WINDOW_HOURS, indiaLocalDateTimeToEpoch } from "@/lib/bookingPolicy";

const HOUR_MS = 60 * 60 * 1000;

describe("stay date parsing", () => {
  it("accepts only strict calendar dates", () => {
    expect(parseCalendarDate("2027-03-01")).toEqual({ year: 2027, month: 3, day: 1 });
    expect(parseCalendarDate("2027-3-1")).toBeNull();
    expect(parseCalendarDate("2027-03-01T10:00:00Z")).toBeNull();
    expect(parseCalendarDate("2027-03-01+05:30")).toBeNull();
    expect(parseCalendarDate("")).toBeNull();
    expect(parseCalendarDate(20270301)).toBeNull();
    expect(parseCalendarDate("2027-02-30")).toBeNull();
    expect(parseCalendarDate("2027-13-01")).toBeNull();
  });

  it("handles leap days without adding a fake 29 February", () => {
    expect(parseCalendarDate("2028-02-29")).not.toBeNull();
    expect(parseCalendarDate("2027-02-29")).toBeNull();
    expect(parseCalendarDate("2100-02-29")).toBeNull();
    expect(parseCalendarDate("2000-02-29")).not.toBeNull();
  });

  it("adds whole calendar days across month and year boundaries", () => {
    expect(addCalendarDays("2027-01-31", 1)).toBe("2027-02-01");
    expect(addCalendarDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addCalendarDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addCalendarDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(addCalendarDays("2027-02-30", 1)).toBeNull();
  });
});

describe("nightsBetween (Indian calendar days)", () => {
  it("counts one night for adjacent dates", () => {
    expect(nightsBetween("2027-01-10", "2027-01-11")).toBe(1);
  });

  it("counts across a month boundary", () => {
    expect(nightsBetween("2027-01-31", "2027-02-02")).toBe(2);
  });

  it("counts across a year boundary", () => {
    expect(nightsBetween("2026-12-30", "2027-01-02")).toBe(3);
  });

  it("counts a leap-day stay", () => {
    expect(nightsBetween("2028-02-28", "2028-03-01")).toBe(2);
    expect(nightsBetween("2028-02-29", "2028-03-01")).toBe(1);
  });

  it("ignores daylight-saving changes in other time zones", () => {
    // US DST starts on 2027-03-14; India has no DST, so the count is pure days.
    expect(nightsBetween("2027-03-13", "2027-03-15")).toBe(2);
    // EU DST ends on 2027-10-31.
    expect(nightsBetween("2027-10-30", "2027-11-01")).toBe(2);
  });

  it("reports zero and negative ranges instead of hiding them", () => {
    expect(nightsBetween("2027-01-10", "2027-01-10")).toBe(0);
    expect(nightsBetween("2027-01-12", "2027-01-10")).toBe(-2);
  });

  it("returns null for malformed dates", () => {
    expect(nightsBetween("2027-02-30", "2027-03-02")).toBeNull();
    expect(nightsBetween("2027-01-01", "not-a-date")).toBeNull();
  });

  it("does not change when the process time zone changes", () => {
    const original = process.env.TZ;
    try {
      process.env.TZ = "UTC";
      const utc = nightsBetween("2027-01-31", "2027-02-02");
      process.env.TZ = "Asia/Kolkata";
      const ist = nightsBetween("2027-01-31", "2027-02-02");
      process.env.TZ = "America/New_York";
      const ny = nightsBetween("2027-01-31", "2027-02-02");
      expect(utc).toBe(2);
      expect(ist).toBe(2);
      expect(ny).toBe(2);
    } finally {
      process.env.TZ = original;
    }
  });
});

describe("validateStayRange", () => {
  it("accepts a one-night stay", () => {
    const result = validateStayRange({ checkIn: "2099-06-01", checkOut: "2099-06-02" });
    expect(result).toEqual({ ok: true, range: { checkIn: "2099-06-01", checkOut: "2099-06-02", nights: 1 } });
  });

  it("refuses a same-day check-in and check-out", () => {
    const result = validateStayRange({ checkIn: "2099-06-01", checkOut: "2099-06-01" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/at least one night/i);
  });

  it("refuses check-out before check-in", () => {
    const result = validateStayRange({ checkIn: "2099-06-05", checkOut: "2099-06-01" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/after check-in/i);
  });

  it("refuses a past check-in against the Indian calendar date", () => {
    const result = validateStayRange({
      checkIn: "2027-01-01",
      checkOut: "2027-01-03",
      todayIst: "2027-01-02",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/past/i);
  });

  it("allows check-in today in India", () => {
    const result = validateStayRange({
      checkIn: "2027-01-02",
      checkOut: "2027-01-04",
      todayIst: "2027-01-02",
    });
    expect(result.ok).toBe(true);
  });

  it("refuses malformed dates", () => {
    expect(validateStayRange({ checkIn: "2027-02-30", checkOut: "2027-03-02" }).ok).toBe(false);
    expect(validateStayRange({ checkIn: "2027-02-01", checkOut: "02-03-2027" }).ok).toBe(false);
    expect(validateStayRange({ checkIn: null, checkOut: "2027-03-02" }).ok).toBe(false);
  });

  it("enforces the platform maximum and accepts the boundary", () => {
    const ninety = validateStayRange({ checkIn: "2099-01-01", checkOut: addCalendarDays("2099-01-01", STAY_MAX_NIGHTS)! });
    expect(ninety.ok).toBe(true);
    const tooLong = validateStayRange({ checkIn: "2099-01-01", checkOut: addCalendarDays("2099-01-01", STAY_MAX_NIGHTS + 1)! });
    expect(tooLong.ok).toBe(false);
    if (!tooLong.ok) expect(tooLong.error).toMatch(/at most 90 nights/i);
  });

  it("refuses a huge stay of several years", () => {
    const result = validateStayRange({ checkIn: "2099-01-01", checkOut: "2102-01-01" });
    expect(result.ok).toBe(false);
  });
});

describe("overlap policy", () => {
  it("treats check-out day as free for the next stay", () => {
    expect(rangesOverlap("2027-01-10", "2027-01-13", "2027-01-13", "2027-01-15")).toBe(false);
  });

  it("detects a partial overlap", () => {
    expect(rangesOverlap("2027-01-10", "2027-01-13", "2027-01-12", "2027-01-15")).toBe(true);
  });

  it("detects a range fully inside another", () => {
    expect(rangesOverlap("2027-01-10", "2027-01-20", "2027-01-12", "2027-01-14")).toBe(true);
  });

  it("detects an event day inside a stay", () => {
    expect(rangesOverlap("2027-01-10", "2027-01-13", "2027-01-11", "2027-01-12")).toBe(true);
  });

  it("never reports overlap for invalid input", () => {
    expect(rangesOverlap("2027-02-30", "2027-03-01", "2027-03-01", "2027-03-02")).toBe(false);
  });
});

describe("stay quote terms", () => {
  it("calculates total from an explicit per-night unit", () => {
    expect(computeStayQuote({ unit: "night", nightlyRate: 8500, nights: 3, fees: 1200 })).toEqual({
      ok: true,
      nightlyRate: 8500,
      nights: 3,
      fees: 1200,
      total: 26700,
    });
  });

  it("refuses a total when the price unit is missing", () => {
    const result = computeStayQuote({ unit: undefined, nightlyRate: 8500, nights: 3 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/per night/i);
  });

  it("refuses a non-night unit for a stay", () => {
    expect(computeStayQuote({ unit: "event", nightlyRate: 8500, nights: 3 }).ok).toBe(false);
  });

  it("refuses a zero or negative nightly rate", () => {
    expect(computeStayQuote({ unit: "night", nightlyRate: 0, nights: 2 }).ok).toBe(false);
    expect(computeStayQuote({ unit: "night", nightlyRate: -1, nights: 2 }).ok).toBe(false);
  });

  it("refuses negative fees", () => {
    expect(computeStayQuote({ unit: "night", nightlyRate: 100, nights: 2, fees: -5 }).ok).toBe(false);
  });

  it("rounds to paise", () => {
    const result = computeStayQuote({ unit: "night", nightlyRate: 100.555, nights: 3, fees: 0.1 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.nightlyRate).toBe(100.56);
      expect(result.total).toBe(301.78);
    }
  });
});

describe("stay quote expiry", () => {
  const now = Date.UTC(2027, 0, 10, 6, 0, 0); // 11:30 IST

  it("uses the normal quote window when check-in is far away", () => {
    const expiry = quoteExpiryForStay(now, "2027-06-01");
    expect(expiry.getTime()).toBe(now + QUOTE_WINDOW_HOURS * HOUR_MS);
  });

  it("caps the quote at the start of check-in in India", () => {
    const checkIn = "2027-01-11"; // next day in IST
    const expiry = quoteExpiryForStay(now, checkIn);
    const checkInStart = indiaLocalDateTimeToEpoch(checkIn, "00:00")!;
    expect(expiry.getTime()).toBe(checkInStart);
    expect(expiry.getTime()).toBeLessThan(now + QUOTE_WINDOW_HOURS * HOUR_MS);
  });

  it("never returns an expiry before now", () => {
    const expiry = quoteExpiryForStay(now, "2020-01-01");
    expect(expiry.getTime()).toBe(now);
  });

  it("falls back to the normal window for an invalid check-in", () => {
    const expiry = quoteExpiryForStay(now, "2027-02-30");
    expect(expiry.getTime()).toBe(now + QUOTE_WINDOW_HOURS * HOUR_MS);
  });
});

describe("labels", () => {
  it("shows a stay range with nights", () => {
    expect(formatStayRange({ checkIn: "2027-01-12", checkOut: "2027-01-15" }))
      .toBe("12 Jan 2027 → 15 Jan 2027 · 3 nights");
    expect(formatStayRange({ checkIn: "2027-01-12", checkOut: "2027-01-13" }))
      .toBe("12 Jan 2027 → 13 Jan 2027 · 1 night");
  });

  it("keeps legacy event leads on their single date", () => {
    expect(formatLeadDates({ eventDate: "2099-06-01" })).toBe("2099-06-01");
    expect(formatLeadDates({ dateMode: "event", eventDate: "2099-06-01", stayCheckIn: null })).toBe("2099-06-01");
  });

  it("uses the range for stay leads", () => {
    expect(formatLeadDates({
      dateMode: "stay",
      eventDate: "2099-06-01",
      stayCheckIn: "2099-06-01",
      stayCheckOut: "2099-06-04",
      stayNights: 3,
    })).toBe("1 Jun 2099 → 4 Jun 2099 · 3 nights");
  });
});
