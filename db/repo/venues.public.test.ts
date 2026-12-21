import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const {
  getDbMock,
  selectMock,
  fromMock,
  whereMock,
  orderByMock,
  limitMock,
  offsetMock,
} = vi.hoisted(() => ({
  getDbMock: vi.fn(),
  selectMock: vi.fn(),
  fromMock: vi.fn(),
  whereMock: vi.fn(),
  orderByMock: vi.fn(),
  limitMock: vi.fn(),
  offsetMock: vi.fn(),
}));

vi.mock("../client", () => ({
  getDb: getDbMock,
}));

import {
  getPublicVenueById,
  getPublicVenuePageBySlug,
  listPublicVenues,
} from "./venues";

const row = {
  id: "venue-123",
  slug: "verified-venue",
  propertyName: "Verified Venue",
  propertyType: "Banquet Hall",
  listingType: "Venue",
  city: null,
  state: "Rajasthan",
  country: "India",
  price: "25000.00",
  priceUnit: "per_event",
  minGuestCapacity: 100,
  maxGuestCapacity: 500,
  coverImage: null,
  images: null,
  amenities: null,
  shortDesc: null,
  description: null,
  verified: true,
  featured: false,
  cancellationPolicy: "Moderate",
  seoTitle: null,
  seoDescription: null,
  seoKeywords: null,
  status: "published",
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-01-02T00:00:00Z"),
  isClaimed: true,
};

function wireSelect(result: unknown[]) {
  limitMock.mockResolvedValue(result);
  offsetMock.mockResolvedValue(result);
  orderByMock.mockReturnValue({ limit: limitMock, offset: offsetMock });
  whereMock.mockReturnValue({ orderBy: orderByMock, limit: limitMock });
  fromMock.mockReturnValue({ where: whereMock });
  selectMock.mockReturnValue({ from: fromMock });
  getDbMock.mockReturnValue({ select: selectMock });
}

describe("canonical public venue repository", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    wireSelect([row]);
  });

  it("normalizes a public list row and drops unknown price fields to null", async () => {
    // listPublicVenues chains .limit(...).offset(...); the other reads stop at
    // .limit(...). Give this call its own chain.
    limitMock.mockReturnValueOnce({ offset: offsetMock });
    offsetMock.mockResolvedValueOnce([row]);
    const venues = await listPublicVenues({ limit: 1000, offset: -5 });
    expect(venues[0]).toMatchObject({
      id: "venue-123",
      propertyName: "Verified Venue",
      category: "Banquet Hall",
      city: "",
      price: 25000,
      priceUnit: "event",
      images: [],
      amenities: [],
      rating: null,
    });
    // The repository clamps to 1..100, not the caller's 1000.
    expect(limitMock).toHaveBeenCalledWith(100);
    expect(offsetMock).toHaveBeenCalledWith(0);

    const projection = selectMock.mock.calls[0]?.[0] as Record<string, unknown>;
    for (const privateField of [
      "ownerUid", "ownerName", "ownerPhone", "ownerEmail", "hostUpiId",
      "address", "pincode", "lat", "lng", "deletedAt",
    ]) {
      expect(projection).not.toHaveProperty(privateField);
    }
  });

  it("ignores an unknown property type instead of sending it to the enum", async () => {
    limitMock.mockReturnValueOnce({ offset: offsetMock });
    offsetMock.mockResolvedValueOnce([row]);
    await listPublicVenues({ propertyType: "Not A Real Category" });
    const where = whereMock.mock.calls[0]?.[0];
    const compiled = new PgDialect().sqlToQuery(where);
    expect(compiled.sql).not.toContain('"property_type" =');
  });

  it("returns a detail row only from the canonical query", async () => {
    const venue = await getPublicVenueById("venue-123");
    expect(venue).toMatchObject({
      id: "venue-123",
      price: 25000,
      priceUnit: "event",
      isClaimed: true,
    });
    expect(venue).not.toHaveProperty("ownerUid");
  });

  it("keeps a quote-led row with no price, and never invents a rate unit", async () => {
    wireSelect([{ ...row, price: null, priceUnit: null }]);
    limitMock.mockReturnValueOnce({ offset: offsetMock });
    offsetMock.mockResolvedValueOnce([{ ...row, price: null, priceUnit: null }]);
    const venues = await listPublicVenues();
    expect(venues[0]).toMatchObject({ id: "venue-123", price: null, priceUnit: null });
  });

  it("serves an ownerless page only through the claim branch", async () => {
    wireSelect([{ ...row, isClaimed: false, verified: false, price: "0", priceUnit: null }]);
    const venue = await getPublicVenuePageBySlug("legacy-venue");
    expect(venue).toMatchObject({ isClaimed: false, price: null, priceUnit: null });
  });

  it("returns null when the canonical query has no row", async () => {
    wireSelect([]);
    await expect(getPublicVenueById("hidden")).resolves.toBeNull();
    await expect(getPublicVenuePageBySlug("hidden")).resolves.toBeNull();
  });

  it("rejects an absent or overlong identifier before querying", async () => {
    await expect(getPublicVenueById("")).resolves.toBeNull();
    await expect(getPublicVenueById("x".repeat(121))).resolves.toBeNull();
    expect(selectMock).not.toHaveBeenCalled();
  });
});
