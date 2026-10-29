import { describe, expect, it } from "vitest";
import { getVenueCategoryAliasLabels, getVenueCategoryMatches } from "@/lib/venueTaxonomy";

describe("getVenueCategoryMatches", () => {
  it("returns null only when no category filter was supplied", () => {
    expect(getVenueCategoryMatches(undefined)).toBeNull();
    expect(getVenueCategoryMatches(null)).toBeNull();
    expect(getVenueCategoryMatches("   ")).toBeNull();
  });

  it.each([
    ["Banquet Hall", ["Banquet Hall"]],
    ["banquet hall", ["Banquet Hall"]],
    ["Premium Resort", ["Resort"]],
    ["Luxury Homestay", ["Homestay"]],
    ["Party Lawn", ["Lawn"]],
    ["Rooftop Venue", ["Rooftop"]],
    ["5-Star Hotel", ["Hotel"]],
  ])("normalizes the historical category alias %s", (input, expected) => {
    expect(getVenueCategoryMatches(input)).toEqual(expected);
  });

  it("maps Corporate Retreat to a documented, bounded composite rather than removing the filter", () => {
    expect(getVenueCategoryMatches("Corporate Retreat")).toEqual([
      "Conference Room", "Resort", "Farmhouse", "Hotel", "Banquet Hall", "Lawn", "Other",
    ]);
  });

  it("fails closed for an unsupported category", () => {
    expect(getVenueCategoryMatches("Imaginary Venue Type")).toEqual([]);
  });

  it("exposes exactly the supported historical alias labels", () => {
    expect(getVenueCategoryAliasLabels()).toEqual([
      "5-Star Hotel",
      "Corporate Retreat",
      "Luxury Homestay",
      "Party Lawn",
      "Premium Resort",
      "Rooftop Venue",
    ]);
  });
});
