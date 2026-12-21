import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db/repo/venues", () => ({
  listPublicVenues: vi.fn(),
}));
vi.mock("@/lib/utils", () => ({
  VENUE_CATEGORIES: ["Banquet Hall", "Other"],
}));

import { NextRequest } from "next/server";
import { listPublicVenues } from "@/db/repo/venues";
import { GET } from "./route";

describe("public venues API", () => {
  beforeEach(() => vi.clearAllMocks());

  it("uses the canonical guest-safe query and bounds pagination", async () => {
    vi.mocked(listPublicVenues).mockResolvedValue([] as never);

    const response = await GET(new NextRequest(
      "https://citiviser.test/api/venues?city=Jaipur&category=Banquet%20Hall&limit=999&offset=-4",
    ));

    expect(response.status).toBe(200);
    expect(listPublicVenues).toHaveBeenCalledWith({
      city: "Jaipur",
      propertyType: "Banquet Hall",
      limit: 50,
      offset: 0,
    });
    expect(response.headers.get("cache-control")).toContain("s-maxage=60");
    await expect(response.json()).resolves.toEqual({ venues: [] });
  });

  it("ignores unsupported categories and invalid limits", async () => {
    vi.mocked(listPublicVenues).mockResolvedValue([] as never);

    const response = await GET(new NextRequest(
      "https://citiviser.test/api/venues?category=not-a-category&limit=nope",
    ));

    expect(response.status).toBe(200);
    expect(listPublicVenues).toHaveBeenCalledWith({
      city: undefined,
      propertyType: undefined,
      limit: 12,
      offset: 0,
    });
  });

  it("returns the same public inventory to anonymous and authenticated callers", async () => {
    const row = {
      id: "venue-1",
      slug: "venue-1",
      propertyName: "Public venue",
      propertyType: "Banquet Hall",
      category: "Banquet Hall",
      listingType: "Venue",
      city: "Jaipur",
      state: "Rajasthan",
      price: 25000,
      priceUnit: "event",
      minGuestCapacity: 50,
      maxGuestCapacity: 200,
      coverImage: null,
      images: [],
      amenities: [],
      shortDesc: null,
      cancellationPolicy: null,
      verified: true,
      featured: false,
      status: "published",
      createdAt: new Date(0).toISOString(),
      updatedAt: new Date(0).toISOString(),
      rating: null,
    };
    vi.mocked(listPublicVenues).mockResolvedValue([row] as never);

    const anonymous = await GET(new NextRequest("https://citiviser.test/api/venues"));
    const authenticated = await GET(new NextRequest("https://citiviser.test/api/venues", {
      headers: { authorization: "Bearer test-token", cookie: "sb-access-token=test" },
    }));

    expect(await anonymous.json()).toEqual(await authenticated.json());
    expect(listPublicVenues).toHaveBeenNthCalledWith(1, expect.anything());
    expect(listPublicVenues).toHaveBeenNthCalledWith(2, expect.anything());
  });

  it("does not cache a database failure", async () => {
    vi.mocked(listPublicVenues).mockRejectedValue(new Error("offline"));
    const response = await GET(new NextRequest("https://citiviser.test/api/venues"));
    expect(response.status).toBe(500);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
