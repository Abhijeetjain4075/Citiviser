import { describe, expect, it } from "vitest";
import { dedupeSitemapEntries } from "@/lib/sitemapUtils";

describe("dedupeSitemapEntries", () => {
  it("removes repeated absolute URLs while preserving first-entry metadata", () => {
    const entries = [
      { url: "https://citiviser.vercel.app/blog/example", priority: 0.7 },
      { url: "https://citiviser.vercel.app/blog/example", priority: 0.6 },
    ];

    expect(dedupeSitemapEntries(entries)).toEqual([entries[0]]);
  });

  it("normalizes query order and trailing slashes before deduplication", () => {
    const entries = [
      { url: "https://citiviser.vercel.app/venues/?category=Banquet%20Hall&city=Delhi" },
      { url: "https://citiviser.vercel.app/venues?city=Delhi&category=Banquet+Hall" },
    ];

    expect(dedupeSitemapEntries(entries)).toHaveLength(1);
    expect(dedupeSitemapEntries(entries)[0].url).toBe(
      "https://citiviser.vercel.app/venues?category=Banquet+Hall&city=Delhi",
    );
  });

  it("preserves the root slash and distinct query parameters", () => {
    const entries = [
      { url: "https://citiviser.vercel.app/" },
      { url: "https://citiviser.vercel.app/venues?city=Delhi" },
      { url: "https://citiviser.vercel.app/venues?city=Noida" },
    ];

    expect(dedupeSitemapEntries(entries).map((entry) => entry.url)).toEqual(
      entries.map((entry) => entry.url),
    );
  });
});
