import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  getDbMock,
  selectMock,
  fromMock,
  whereMock,
  orderByMock,
  limitMock,
} = vi.hoisted(() => ({
  getDbMock: vi.fn(),
  selectMock: vi.fn(),
  fromMock: vi.fn(),
  whereMock: vi.fn(),
  orderByMock: vi.fn(),
  limitMock: vi.fn(),
}));

vi.mock("../client", () => ({
  getDb: getDbMock,
}));

import { getPublicVenuePageBySlug, listPublicVenueReviews } from "./venues";

const venueRow = {
  id: "venue-123",
  slug: "verified-venue",
  propertyName: "Verified Venue",
  propertyType: "Banquet Hall",
  category: "Banquet Hall",
  listingType: "Venue",
  city: "Jaipur",
  state: "Rajasthan",
  country: "India",
  price: "25000.00",
  priceUnit: "per_event",
  minGuestCapacity: 100,
  maxGuestCapacity: 500,
  coverImage: null,
  images: null,
  amenities: null,
  description: "Public description",
  shortDesc: null,
  verified: true,
  featured: false,
  cancellationPolicy: "Moderate",
  seoTitle: null,
  seoDescription: null,
  seoKeywords: [],
  status: "published",
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-01-02T00:00:00Z"),
  isClaimed: true,
};

const reviewRows = [{
  id: "review-123",
  venueId: "venue-123",
  authorName: "Guest",
  rating: 5,
  text: "Good venue",
  createdAt: new Date("2026-02-01T00:00:00Z"),
}];

describe("least-privilege public venue detail repository", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    whereMock.mockReturnValue({ orderBy: orderByMock, limit: limitMock });
    orderByMock.mockReturnValue({ limit: limitMock });
    fromMock.mockReturnValue({ where: whereMock });
    selectMock.mockReturnValue({ from: fromMock });
    getDbMock.mockReturnValue({ select: selectMock });
  });

  it("returns a verified host-owned page using a fixed guest-safe projection", async () => {
    limitMock.mockResolvedValueOnce([venueRow]);

    const result = await getPublicVenuePageBySlug("verified-venue");

    expect(result).toMatchObject({
      id: "venue-123",
      propertyName: "Verified Venue",
      listingType: "Venue",
      city: "Jaipur",
      price: 25000,
      priceUnit: "per_event",
      isClaimed: true,
      verified: true,
    });
    expect(whereMock).toHaveBeenCalledOnce();
    expect(limitMock).toHaveBeenCalledWith(1);

    const projection = selectMock.mock.calls[0]?.[0] as Record<string, unknown>;
    for (const field of [
      "id", "slug", "propertyName", "propertyType", "category", "listingType",
      "city", "state", "country", "price", "priceUnit", "minGuestCapacity",
      "maxGuestCapacity", "coverImage", "images", "amenities", "description",
      "shortDesc", "verified", "featured", "cancellationPolicy", "seoTitle",
      "seoDescription", "seoKeywords", "status", "createdAt", "updatedAt",
      "isClaimed",
    ]) expect(projection).toHaveProperty(field);

    for (const privateField of [
      "ownerUid", "ownerName", "ownerPhone", "ownerEmail", "hostUpiId",
      "address", "pincode", "lat", "lng", "verifiedByAdminId",
      "moderationNotes", "deletedAt",
    ]) expect(projection).not.toHaveProperty(privateField);
  });

  it("normalizes an unlisted host price to null rather than a zero-price offer", async () => {
    limitMock.mockResolvedValueOnce([{ ...venueRow, price: "0", priceUnit: null }]);

    const result = await getPublicVenuePageBySlug("legacy-venue");

    expect(result?.price).toBeNull();
    expect(result?.priceUnit).toBeUndefined();
  });

  it("returns null when the canonical query has no eligible public or claim-only row", async () => {
    limitMock.mockResolvedValueOnce([]);

    await expect(getPublicVenuePageBySlug("hidden-venue")).resolves.toBeNull();
  });

  it("uses a strict guest-safe review projection without author identifiers", async () => {
    limitMock.mockResolvedValueOnce(reviewRows);

    const reviews = await listPublicVenueReviews("venue-123", 100);

    expect(reviews).toEqual(reviewRows);
    expect(orderByMock).toHaveBeenCalledOnce();
    expect(limitMock).toHaveBeenCalledWith(10);

    const projection = selectMock.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(Object.keys(projection).sort()).toEqual([
      "id", "venueId", "authorName", "rating", "text", "createdAt",
    ].sort());
    expect(projection).not.toHaveProperty("authorUid");
  });
});
