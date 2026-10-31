import { describe, expect, it } from "vitest";
import { getExplicitBudgetUnit, getExplicitBudgetUnitFromMessages } from "@/lib/budgetPolicy";

describe("explicit budget billing period", () => {
  it.each([
    ["₹80,000 per event", "per_event"],
    ["budget is 10k per-event", "per_event"],
    ["₹5,000 per day", "per_day"],
    ["₹7,000/day", "per_day"],
    ["₹4,000 per night", "per_night"],
    ["₹6,000/night", "per_night"],
  ])("detects explicit unit in %s", (text, unit) => {
    expect(getExplicitBudgetUnit(text)).toBe(unit);
  });

  it.each([
    "Budget ₹80,000 for a wedding",
    "I need a venue for one day",
    "Need a stay for 3 nights",
    "₹5,000 per day or per night",
    "per event and per day",
  ])("does not infer or resolve ambiguous units in %s", (text) => {
    expect(getExplicitBudgetUnit(text)).toBeNull();
  });

  it("uses only user messages when reading conversation history", () => {
    expect(getExplicitBudgetUnitFromMessages([
      { role: "assistant", content: "The price is per night." },
      { role: "user", content: "My budget is ₹6,000 per night." },
    ])).toBe("per_night");
  });
});
