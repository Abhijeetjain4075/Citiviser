import { describe, expect, it } from "vitest";
import { toPublicVenueCard, type PublicVenueSource } from "@/lib/publicVenue";

const source: PublicVenueSource & Record<string, unknown> = {
  id: "venue-1",
  slug: "blue-hall",
  propertyName: "Blue Hall",
  description: "An event venue listing.",
  propertyType: "Banquet Hall",
  listingType: "Venue",
  city: "Delhi",
  state: "Delhi",
  price: "15000.00",
  priceUnit: "per_event",
  minGuestCapacity: 20,
  maxGuestCapacity: 200,
  coverImage: "https://res.cloudinary.com/demo/image/upload/venue.jpg",
  images: ["https://res.cloudinary.com/demo/image/upload/venue.jpg"],
  amenities: ["Parking", "WiFi"],
  status: "published",
  verified: true,
  ownerUid: "private-owner-id",
  ownerEmail: "owner@example.test",
  ownerPhone: "+919999999999",
  hostUpiId: "host@bank",
  seoKeywords: ["private-seo-keyword"],
  verifiedByAdminId: "internal-moderator-id",
  kycDocUrl: "https://private.example.test/document",
};

describe("toPublicVenueCard", () => {
  it("serializes only explicitly allowlisted fields", () => {
    const dto = toPublicVenueCard(source);
    expect(dto).toMatchObject({
      id: "venue-1",
      propertyName: "Blue Hall",
      category: "Banquet Hall",
      city: "Delhi",
      price: 15000,
      priceUnit: "event",
      status: "published",
      verified: true,
    });
    for (const field of [
      "ownerUid", "ownerEmail", "ownerPhone", "hostUpiId", "seoKeywords",
      "verifiedByAdminId", "kycDocUrl",
    ]) {
      expect(dto).not.toHaveProperty(field);
    }
  });

  it("fails closed on malformed price values and unknown categories", () => {
    const dto = toPublicVenueCard({ ...source, price: "₹15,000", propertyType: "Unrecognized" });
    expect(dto.price).toBe(0);
    expect(dto.category).toBe("Other");
  });

  it("normalizes legacy price units without spreading raw values", () => {
    expect(toPublicVenueCard({ ...source, priceUnit: "per_night" }).priceUnit).toBe("night");
    expect(toPublicVenueCard({ ...source, priceUnit: "unknown-private-unit" }).priceUnit).toBeUndefined();
  });
});
