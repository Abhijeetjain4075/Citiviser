import { describe, it, expect } from "vitest";
import { Schemas } from "./validation";

describe("Schemas.phoneIndia", () => {
  it("accepts valid 6-9 start 10-digit", () => {
    expect(Schemas.phoneIndia.safeParse("9876543210").success).toBe(true);
    expect(Schemas.phoneIndia.safeParse("6123456789").success).toBe(true);
  });
  it("rejects 0/1-5 start and short", () => {
    expect(Schemas.phoneIndia.safeParse("0000000000").success).toBe(false);
    expect(Schemas.phoneIndia.safeParse("1234567890").success).toBe(false);
    expect(Schemas.phoneIndia.safeParse("987654321").success).toBe(false);
  });
});

describe("Schemas.upiId", () => {
  it("accepts name@bank", () => {
    expect(Schemas.upiId.safeParse("host@okhdfc").success).toBe(true);
  });
  it("rejects bare xxxxx and missing @", () => {
    expect(Schemas.upiId.safeParse("xxxxx").success).toBe(false);
    expect(Schemas.upiId.safeParse("abc@").success).toBe(false);
  });
});

describe("Schemas.utr", () => {
  it("accepts 12 alnum uppercased", () => {
    expect(Schemas.utr.safeParse("hdfc01234567").success).toBe(true);
  });
  it("rejects 11/13 and symbols", () => {
    expect(Schemas.utr.safeParse("HDFC0123456").success).toBe(false);
    expect(Schemas.utr.safeParse("1234-56789012").success).toBe(false);
  });
});

describe("refund tiers (pure math mirror of cancelBooking)", () => {
  function tier(hours: number, advance: number) {
    if (hours >= 72) return Math.round(advance * 0.5);
    if (hours >= 24) return Math.round(advance * 0.25);
    return 0;
  }
  it("50/25/0 boundaries", () => {
    expect(tier(72, 2000)).toBe(1000);
    expect(tier(24, 2000)).toBe(500);
    expect(tier(23.9, 2000)).toBe(0);
  });
});
