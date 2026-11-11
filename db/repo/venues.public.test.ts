import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  getDbMock,
  selectMock,
  fromMock,
  whereMock,
  limitMock,
} = vi.hoisted(() => ({
  getDbMock: vi.fn(),
  selectMock: vi.fn(),
  fromMock: vi.fn(),
  whereMock: vi.fn(),
  limitMock: vi.fn(),
}));

vi.mock("../client", () => ({
  getDb: getDbMock,
}));

import { getPublicVenueById } from "./venues";

const databaseRow = {
  id: "venue-123",
  slug: "verified-venue",
  propertyName: "Verified Venue",
  propertyType: "Banquet Hall",
  category: "Banquet Hall",
  listingType: "Venue",
  city: null,
  state: "Rajasthan",
  price: "25000.00",
  priceUnit: null,
  minGuestCapacity: 100,
  maxGuestCapacity: 500,
  coverImage: null,
  images: null,
  amenities: null,
  description: null,
  shortDesc: null,
  verified: true,
  featured: false,
  cancellationPolicy: "Moderate",
  status: "published",
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-01-02T00:00:00Z"),
  isClaimed: true,
};

describe("getPublicVenueById", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    limitMock.mockResolvedValue([databaseRow]);
    whereMock.mockReturnValue({ limit: limitMock });
    fromMock.mockReturnValue({ where: whereMock });
    selectMock.mockReturnValue({ from: fromMock });
    getDbMock.mockReturnValue({ select: selectMock });
  });

  it("uses a fixed guest-safe projection and normalizes public fields", async () => {
    const venue = await getPublicVenueById("venue-123");

    expect(venue).toMatchObject({
      id: "venue-123",
      propertyName: "Verified Venue",
      category: "Banquet Hall",
      city: "",
      description: "",
      images: [],
      amenities: [],
      price: 25000,
      priceUnit: undefined,
      isClaimed: true,
      verified: true,
      status: "published",
    });
    expect(selectMock).toHaveBeenCalledOnce();
    expect(fromMock).toHaveBeenCalledOnce();
    expect(whereMock).toHaveBeenCalledOnce();
    expect(limitMock).toHaveBeenCalledWith(1);

    const projection = selectMock.mock.calls[0]?.[0] as Record<string, unknown>;
    for (const publicField of [
      "id", "slug", "propertyName", "propertyType", "category",
      "listingType", "city", "state", "price", "priceUnit",
      "minGuestCapacity", "maxGuestCapacity", "coverImage", "images",
      "amenities", "description", "shortDesc", "verified", "featured",
      "cancellationPolicy", "status", "createdAt", "updatedAt", "isClaimed",
    ]) {
      expect(projection).toHaveProperty(publicField);
    }
    for (const privateField of [
      "ownerUid", "ownerName", "ownerPhone", "ownerEmail",
      "hostUpiId", "address", "pincode", "lat", "lng",
      "seoTitle", "seoDescription", "seoKeywords",
    ]) {
      expect(projection).not.toHaveProperty(privateField);
    }
  });

  it("returns null for a record rejected by the canonical public query", async () => {
    limitMock.mockResolvedValue([]);

    await expect(getPublicVenueById("unverified-venue")).resolves.toBeNull();
    expect(whereMock).toHaveBeenCalledOnce();
    expect(limitMock).toHaveBeenCalledWith(1);
  });

  it("keeps an absent or zero host rate unknown rather than converting it to free", async () => {
    limitMock.mockResolvedValue([{ ...databaseRow, price: "0" }]);

    const venue = await getPublicVenueById("venue-no-rate");

    expect(venue?.price).toBeNull();
    expect(venue?.priceUnit).toBeUndefined();
  });
});
