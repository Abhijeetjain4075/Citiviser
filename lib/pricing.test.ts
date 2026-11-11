import { describe, expect, it } from "vitest";
import { getPriceUnitLabel } from "./pricing";

describe("getPriceUnitLabel", () => {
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

  it.each([null, undefined, "", "   ", "unknown"])("returns null for missing or unsupported unit %s", (input) => {
    expect(getPriceUnitLabel(input)).toBeNull();
  });
});
