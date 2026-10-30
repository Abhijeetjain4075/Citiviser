import { describe, expect, it } from "vitest";
import { getVenuePrice, getVenuePriceUnitLabel, isVenuePriceUnitCompatible } from "./venuePricing";

describe("getVenuePrice", () => {
  it("accepts positive numeric and decimal string prices", () => {
    expect(getVenuePrice(12500)).toBe(12500);
    expect(getVenuePrice("12500")).toBe(12500);
    expect(getVenuePrice("12500.50")).toBe(12500.5);
  });

  it("treats missing, zero, negative, non-finite and malformed prices as unavailable", () => {
    expect(getVenuePrice(null)).toBeNull();
    expect(getVenuePrice(undefined)).toBeNull();
    expect(getVenuePrice(0)).toBeNull();
    expect(getVenuePrice("0")).toBeNull();
    expect(getVenuePrice(-1)).toBeNull();
    expect(getVenuePrice(Number.NaN)).toBeNull();
    expect(getVenuePrice("12,000")).toBeNull();
    expect(getVenuePrice("1.234")).toBeNull();
  });
});

describe("getVenuePriceUnitLabel", () => {
  it.each(["day", "per_day"])("normalizes %s to a daily unit", (value) => {
    expect(getVenuePriceUnitLabel(value)).toBe("/ day");
  });
  it.each(["night", "per_night"])("normalizes %s to a nightly unit", (value) => {
    expect(getVenuePriceUnitLabel(value)).toBe("/ night");
  });
  it.each(["event", "per_event"])("normalizes %s to an event unit", (value) => {
    expect(getVenuePriceUnitLabel(value)).toBe("/ event");
  });
  it.each(["hour", "per_hour"])("normalizes %s to an hourly unit", (value) => {
    expect(getVenuePriceUnitLabel(value)).toBe("/ hour");
  });
  it("does not invent a unit when the stored value is absent or unknown", () => {
    expect(getVenuePriceUnitLabel(null)).toBeNull();
    expect(getVenuePriceUnitLabel(undefined)).toBeNull();
    expect(getVenuePriceUnitLabel("monthly")).toBeNull();
  });
});

describe("isVenuePriceUnitCompatible", () => {
  it.each([
    ["Venue", "per_event", true],
    ["Venue", "per_day", true],
    ["Venue", "per_night", false],
    ["Venue", "per_hour", false],
    ["Stay", "per_night", true],
    ["Stay", "per_day", true],
    ["Stay", "per_event", false],
    ["Stay", "per_hour", false],
    ["Unknown", "per_day", false],
  ])("checks %s / %s against the date-based booking contract", (listingType, priceUnit, expected) => {
    expect(isVenuePriceUnitCompatible(listingType, priceUnit)).toBe(expected);
  });
});
