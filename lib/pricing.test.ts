import { describe, expect, it } from "vitest";
import { getPriceUnitLabel, parsePublicPrice, PUBLIC_PRICE_UNITS } from "./pricing";

describe("public price policy", () => {
  it.each([
    ["day", "day"],
    ["per_day", "day"],
    ["night", "night"],
    ["per_night", "night"],
    ["event", "event"],
    ["per_event", "event"],
    ["hour", "hour"],
    ["per_hour", "hour"],
    [" PER_EVENT ", "event"],
  ])("maps %s to %s", (input, expected) => {
    expect(getPriceUnitLabel(input)).toBe(expected);
  });

  it.each([null, undefined, "", "   ", "unknown", "month"])(
    "returns null for a missing or unsupported unit %s",
    (input) => {
      expect(getPriceUnitLabel(input)).toBeNull();
    },
  );

  it.each([
    ["25000.00", 25000],
    ["500", 500],
    [25000, 25000],
  ])("parses %s as a known positive rate", (input, expected) => {
    expect(parsePublicPrice(input)).toBe(expected);
  });

  it.each([
    "0", "0.00", "-1", "abc", "", "  ", "1e3", "12,000", null, undefined, 0, -5,
    Number.NaN, Number.POSITIVE_INFINITY,
  ])("keeps an unusable rate %s unknown", (input) => {
    expect(parsePublicPrice(input)).toBeNull();
  });

  it("keeps the SQL unit list and the application mapping in sync", () => {
    expect(PUBLIC_PRICE_UNITS).toEqual([
      "day", "per_day", "night", "per_night",
      "event", "per_event", "hour", "per_hour",
    ]);
  });
});
