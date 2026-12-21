import { beforeEach, describe, expect, it, vi } from "vitest";

const { revalidatePathMock, getDbMock, limitMock } = vi.hoisted(() => ({
  revalidatePathMock: vi.fn(),
  getDbMock: vi.fn(),
  limitMock: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));
vi.mock("@/db/client", () => ({ getDb: getDbMock }));
vi.mock("@/lib/cityRouteAllowlist", () => ({
  slugifyCityRoute: (city: string) => city.trim().toLowerCase().replace(/\s+/g, "-"),
}));

import { revalidateVenueSurfaces } from "./revalidateVenue";

function wire(city: string | null) {
  limitMock.mockResolvedValue([{ slug: "verified-venue", city }]);
  const where = vi.fn().mockReturnValue({ limit: limitMock });
  const from = vi.fn().mockReturnValue({ where });
  getDbMock.mockReturnValue({ select: vi.fn().mockReturnValue({ from }) });
}

describe("venue cache invalidation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    wire("Jaipur");
  });

  it("drops the detail, city, directory, homepage and discovery caches", async () => {
    await revalidateVenueSurfaces("venue-1");
    const paths = revalidatePathMock.mock.calls.map((call) => call[0]);
    expect(paths).toEqual([
      "/venues/verified-venue",
      "/jaipur",
      "/",
      "/venues",
      "/sitemap.xml",
      "/feed.xml",
      "/atom.xml",
    ]);
  });

  it("never turns a cache failure into a failed write", async () => {
    getDbMock.mockImplementation(() => { throw new Error("database unavailable"); });
    await expect(revalidateVenueSurfaces("venue-1")).resolves.toBeUndefined();
  });
});
