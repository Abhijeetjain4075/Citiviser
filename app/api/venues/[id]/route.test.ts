import { beforeEach, describe, expect, it, vi } from "vitest";

const { getPublicVenueByIdMock } = vi.hoisted(() => ({
  getPublicVenueByIdMock: vi.fn(),
}));

vi.mock("@/db/repo/venues", () => ({
  getPublicVenueById: getPublicVenueByIdMock,
}));

import { NextRequest } from "next/server";
import { GET } from "./route";

const publicVenue = {
  id: "venue-123",
  slug: "venue-123",
  propertyName: "Verified venue",
  propertyType: "Banquet Hall",
  category: "Banquet Hall",
  listingType: "Venue",
  city: "Jaipur",
  state: "Rajasthan",
  price: 25000,
  priceUnit: "event",
  minGuestCapacity: 100,
  maxGuestCapacity: 500,
  coverImage: null,
  images: [],
  amenities: [],
  description: "Public venue description",
  status: "published",
  verified: true,
  isClaimed: true,
};

function request(id: string) {
  return GET(
    new NextRequest(`https://citiviser.test/api/venues/${id}`),
    { params: Promise.resolve({ id }) },
  );
}

describe("GET /api/venues/[id]", () => {
  beforeEach(() => vi.clearAllMocks());

  it("delegates to the canonical guest-safe repository", async () => {
    getPublicVenueByIdMock.mockResolvedValue(publicVenue);
    const response = await request("venue-123");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("s-maxage=300");
    await expect(response.json()).resolves.toEqual({ venue: publicVenue });
    expect(getPublicVenueByIdMock).toHaveBeenCalledWith("venue-123");
  });

  it("returns 404 when the canonical predicate rejects the record", async () => {
    getPublicVenueByIdMock.mockResolvedValue(null);
    const response = await request("unverified-venue");
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("rejects invalid or overlong IDs before querying", async () => {
    const response = await request("x".repeat(121));
    expect(response.status).toBe(400);
    expect(getPublicVenueByIdMock).not.toHaveBeenCalled();
  });
});
