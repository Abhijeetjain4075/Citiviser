import { describe, expect, it } from "vitest";
import {
  isKnownCityRouteSlug,
  KNOWN_CITY_SLUGS,
  slugifyCityRoute,
} from "./cityRouteAllowlist";

describe("canonical city route allowlist", () => {
  it("normalizes supported city names consistently", () => {
    expect(slugifyCityRoute("Delhi NCR")).toBe("delhi-ncr");
    expect(isKnownCityRouteSlug("Delhi")).toBe(true);
    expect(isKnownCityRouteSlug("delhi-ncr")).toBe(true);
    expect(isKnownCityRouteSlug("jaipur")).toBe(true);
  });

  it("does not classify arbitrary slugs as cities", () => {
    expect(isKnownCityRouteSlug("nonexistent-audit-path")).toBe(false);
    expect(isKnownCityRouteSlug("manifest.webmanifest")).toBe(false);
    expect(isKnownCityRouteSlug("%E0%A4%A")).toBe(false);
  });

  it("contains only unique, normalized route slugs", () => {
    const slugs = [...KNOWN_CITY_SLUGS];
    expect(slugs.length).toBe(new Set(slugs).size);
    expect(slugs.every((slug) => slug === slugifyCityRoute(slug))).toBe(true);
  });
});
