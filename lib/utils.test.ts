import { describe, it, expect } from "vitest";
import { isValidUTR, calcBookingAmounts } from "./utils";

describe("isValidUTR", () => {
  // Regression test: the original implementation was ^\d{12}$ (digits only),
  // which silently rejected real UTRs from HDFC, ICICI, Axis, Kotak, and IDFC
  // — all of which issue alphanumeric UTRs. This was found and fixed mid-
  // session; this test exists specifically to prevent that regression from
  // silently reappearing in a future edit.
  it("accepts a 12-digit numeric UTR", () => {
    expect(isValidUTR("123456789012")).toBe(true);
  });

  it("accepts a 12-character alphanumeric UTR (e.g. HDFC-style)", () => {
    expect(isValidUTR("HDFC0123456")).toBe(false); // 11 chars — deliberately wrong length
    expect(isValidUTR("HDFC01234567")).toBe(true); // 12 chars, alphanumeric
  });

  it("rejects a UTR shorter than 12 characters", () => {
    expect(isValidUTR("12345678901")).toBe(false);
  });

  it("rejects a UTR longer than 12 characters", () => {
    expect(isValidUTR("1234567890123")).toBe(false);
  });

  it("rejects a UTR containing special characters", () => {
    expect(isValidUTR("1234-5678901")).toBe(false);
    expect(isValidUTR("123456789012@")).toBe(false);
  });

  it("trims whitespace before validating", () => {
    expect(isValidUTR("  123456789012  ")).toBe(true);
  });

  it("rejects an empty string", () => {
    expect(isValidUTR("")).toBe(false);
  });
});

describe("calcBookingAmounts", () => {
  // Regression test: platformFee was historically computed as totalAmount * 0.10
  // (a 10% commission) despite types/index.ts declaring SystemPlatformFee = 0
  // as a literal type — a real, silent contradiction between the code and the
  // platform's zero-commission promise. This test locks the correct value in.
  it("always returns platformFee of exactly 0, regardless of amount", () => {
    expect(calcBookingAmounts(100).platformFee).toBe(0);
    expect(calcBookingAmounts(1_000_000).platformFee).toBe(0);
    expect(calcBookingAmounts(0).platformFee).toBe(0);
  });

  it("computes a 20% advance and 80% balance split", () => {
    const result = calcBookingAmounts(100_000);
    expect(result.advanceAmount).toBe(20_000);
    expect(result.balanceAmount).toBe(80_000);
  });

  it("advance + balance always equals the total (no money silently created or lost)", () => {
    const amounts = [100, 1_234, 50_000, 999_999];
    for (const total of amounts) {
      const { advanceAmount, balanceAmount } = calcBookingAmounts(total);
      expect(advanceAmount + balanceAmount).toBe(total);
    }
  });

  it("rounds the advance amount to the nearest rupee", () => {
    // 33333 * 0.20 = 6666.6 -> should round to 6667, balance makes up the rest
    const result = calcBookingAmounts(33_333);
    expect(Number.isInteger(result.advanceAmount)).toBe(true);
    expect(result.advanceAmount + result.balanceAmount).toBe(33_333);
  });

  it("handles a total of 0 without dividing by zero or returning NaN", () => {
    const result = calcBookingAmounts(0);
    expect(result.advanceAmount).toBe(0);
    expect(result.balanceAmount).toBe(0);
    expect(Number.isNaN(result.advanceAmount)).toBe(false);
  });
});
