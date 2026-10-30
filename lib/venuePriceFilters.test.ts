import { describe, expect, it } from "vitest";
import { compareVenuePrices, passesVenueBudget } from "@/lib/venuePriceFilters";

describe("billing-period-aware public venue price filters", () => {
  it("does not apply a budget ceiling when the user has not specified a period", () => {
    expect(passesVenueBudget({ price: 900_000, priceUnit: "per_night" }, 100_000, "")).toBe(true);
    expect(passesVenueBudget({ price: 900_000, priceUnit: "per_event" }, 100_000, "")).toBe(true);
  });

  it("filters only listings whose price period exactly matches the selected period", () => {
    expect(passesVenueBudget({ price: 80_000, priceUnit: "per_event" }, 100_000, "per_event")).toBe(true);
    expect(passesVenueBudget({ price: 120_000, priceUnit: "per_event" }, 100_000, "per_event")).toBe(false);
    expect(passesVenueBudget({ price: 80_000, priceUnit: "per_day" }, 100_000, "per_event")).toBe(false);
    expect(passesVenueBudget({ price: 80_000, priceUnit: "per_night" }, 100_000, "per_event")).toBe(false);
  });

  it("accepts normalized public DTO units from the public venue adapter", () => {
    expect(passesVenueBudget({ price: 80_000, priceUnit: "event" }, 100_000, "per_event")).toBe(true);
    expect(passesVenueBudget({ price: 80_000, priceUnit: "day" }, 100_000, "per_day")).toBe(true);
    expect(passesVenueBudget({ price: 80_000, priceUnit: "night" }, 100_000, "per_night")).toBe(true);
    expect(passesVenueBudget({ price: 80_000, priceUnit: "day" }, 100_000, "per_event")).toBe(false);
  });

  it("keeps legacy rows with a missing billing unit visible but non-comparable", () => {
    const legacy = { price: 45_000 };
    expect(passesVenueBudget(legacy, 100_000, "per_event")).toBe(false);
    expect(passesVenueBudget(legacy, 100_000, "")).toBe(true);
    expect(compareVenuePrices(
      legacy,
      { price: 20_000, priceUnit: "event" },
      "asc",
      "per_event",
    )).toBe(1);
  });

  it("does not treat unknown, zero or nonnumeric price as a comparable price", () => {
    expect(passesVenueBudget({ price: 0, priceUnit: "per_event" }, 100_000, "per_event")).toBe(false);
    expect(passesVenueBudget({ price: "unknown", priceUnit: "per_event" }, 100_000, "per_event")).toBe(false);
    expect(passesVenueBudget({ price: null, priceUnit: "per_event" }, 100_000, "per_event")).toBe(false);
  });

  it("keeps incompatible price periods after comparable listings for both sort directions", () => {
    const comparable = { price: 80_000, priceUnit: "event" };
    const incompatible = { price: 1_000, priceUnit: "day" };
    expect(compareVenuePrices(incompatible, comparable, "asc", "per_event")).toBeGreaterThan(0);
    expect(compareVenuePrices(incompatible, comparable, "desc", "per_event")).toBeGreaterThan(0);
  });

  it("treats the catalogue's Any Price maximum as no budget filter", () => {
    expect(passesVenueBudget({ price: 900_000, priceUnit: "per_night" }, 500_000, "per_event")).toBe(true);
  });

  it("does not order prices across incompatible billing periods", () => {
    const a = { price: 20_000, priceUnit: "per_day" };
    const b = { price: 80_000, priceUnit: "per_event" };
    expect(compareVenuePrices(a, b, "asc", "")).toBe(0);
    expect(compareVenuePrices(a, b, "asc", "per_day")).toBeLessThan(0);
    // A non-matching billing period remains visible but is not comparable,
    // so it must remain after the per-day listing for either sort direction.
    expect(compareVenuePrices(a, b, "desc", "per_day")).toBeLessThan(0);
  });
});
