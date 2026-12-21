import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/site", () => ({ getBaseUrl: () => "https://citiviser.test" }));
vi.mock("@/db/repo/venues", () => ({
  listPublicVenueCities: vi.fn(),
  listPublicVenueSitemapEntries: vi.fn(),
}));
vi.mock("@/db/repo/blogs", () => ({
  listPublishedBlogSitemapEntries: vi.fn(),
}));
vi.mock("@/lib/rankEngine", () => ({
  TARGET_CITIES: ["Jaipur", "Pune"],
  VENUE_CATEGORIES_SEO: ["Banquet Hall"],
  getSpiderwebLinks: (city: string, category: string) => [
    { href: `/venues?city=${encodeURIComponent(city)}&category=${encodeURIComponent(category)}`, label: category },
  ],
}));

import { listPublicVenueCities, listPublicVenueSitemapEntries } from "@/db/repo/venues";
import { listPublishedBlogSitemapEntries } from "@/db/repo/blogs";
import sitemap from "./sitemap";

describe("sitemap", () => {
  afterEach(() => vi.clearAllMocks());

  it("lists only public venue slugs and cities with public inventory", async () => {
    vi.mocked(listPublishedBlogSitemapEntries).mockResolvedValue([] as never);
    vi.mocked(listPublicVenueSitemapEntries).mockResolvedValue([
      { slug: "verified-venue", updatedAt: new Date("2026-01-01T00:00:00Z") },
    ] as never);
    vi.mocked(listPublicVenueCities).mockResolvedValue(["Jaipur"]);

    const entries = await sitemap();
    const urls = entries.map((entry) => entry.url);

    expect(urls).toContain("https://citiviser.test/venues/verified-venue");
    expect(urls).toContain("https://citiviser.test/jaipur");
    expect(urls).not.toContain("https://citiviser.test/pune");
  });

  it("fails safe with no city URLs when the inventory query fails", async () => {
    vi.mocked(listPublishedBlogSitemapEntries).mockResolvedValue([] as never);
    vi.mocked(listPublicVenueSitemapEntries).mockResolvedValue([] as never);
    vi.mocked(listPublicVenueCities).mockRejectedValue(new Error("offline"));

    const entries = await sitemap();
    const urls = entries.map((entry) => entry.url);
    expect(urls).not.toContain("https://citiviser.test/jaipur");
    expect(urls).not.toContain("https://citiviser.test/pune");
  });
});
