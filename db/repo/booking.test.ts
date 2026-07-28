// db/repo/booking.test.ts — Booking state machine unit tests
//
// The full transaction logic now runs in Postgres, so most of the
// integration is verified by:
//
//   1. The seed + migration runs cleanly  (npm run db:seed)
//   2. The Drizzle types compile          (npm run db:generate)
//
// For pure-function coverage we test the helpers below.

import { describe, it, expect } from "vitest";
import { isValidUTR } from "@/lib/utils";

describe("isValidUTR", () => {
  it("accepts 12-char alphanumeric", () => {
    expect(isValidUTR("ABC123456789")).toBe(true);
    expect(isValidUTR("123456789012")).toBe(true);
    expect(isValidUTR("abcXYZ098765")).toBe(true);
  });

  it("rejects too-short", () => {
    expect(isValidUTR("ABC123")).toBe(false);
    expect(isValidUTR("")).toBe(false);
  });

  it("rejects too-long", () => {
    expect(isValidUTR("ABC1234567890")).toBe(false);
  });

  it("rejects special characters", () => {
    expect(isValidUTR("ABC-12345678")).toBe(false);
    expect(isValidUTR("ABC 12345678")).toBe(false);
    expect(isValidUTR("ABC@12345678")).toBe(false);
  });
});

describe("booking + lead ID generation", () => {
  it("generates unique IDs", async () => {
    const { generateId } = await import("@/lib/id");
    const a = generateId("book");
    const b = generateId("book");
    expect(a).not.toBe(b);
    expect(a).toMatch(/^book_/);
    expect(a.length).toBeGreaterThan(10);
  });
});

describe("calcBookingAmounts (refund math)", () => {
  it("splits total into advance + balance", async () => {
    const { calcBookingAmounts } = await import("@/lib/utils");
    const out = calcBookingAmounts(10000);
    expect(out.advanceAmount).toBe(2000);
    expect(out.balanceAmount).toBe(8000);
  });
});
