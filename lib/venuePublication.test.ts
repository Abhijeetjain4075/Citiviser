import { describe, expect, it } from "vitest";
import { getVenuePublicationBlockers, isPubliclyBookableVenue } from "./venuePublication";

const candidate = {
  id: "venue_123",
  status: "pending",
  ownerUid: "host_uid_123",
  verified: false,
  deletedAt: null,
  propertyName: "Garden Banquet Hall",
  listingType: "Venue",
  address: "Plot 10, Sector 18, Noida",
  city: "Noida",
  state: "Uttar Pradesh",
  pincode: "201301",
  price: "25000",
  priceUnit: "per_event",
  description: "A well-maintained event venue with a covered hall and outdoor lawn.",
  coverImage: "https://res.cloudinary.com/citiviser/image/upload/venue.jpg",
  images: ["https://res.cloudinary.com/citiviser/image/upload/venue.jpg"],
  ownerName: "Host Name",
  ownerPhone: "+919876543210",
  hostUpiId: "host@bank",
};

describe("venue publication readiness", () => {
  it("accepts a complete Venue review candidate", () => {
    expect(getVenuePublicationBlockers(candidate)).toEqual([]);
  });

  it("requires an explicit Stay price unit and never infers one", () => {
    const stay = { ...candidate, listingType: "Stay", priceUnit: "per_event" };
    expect(getVenuePublicationBlockers(stay).map((x) => x.code)).toContain("stay-price-unit");
    expect(getVenuePublicationBlockers({ ...stay, priceUnit: "per_night" })).toEqual([]);
  });

  it("blocks ownerless, unclaimed, deleted, or previously reviewed rows", () => {
    const blockers = getVenuePublicationBlockers({
      ...candidate,
      ownerUid: null,
      status: "unclaimed",
      deletedAt: new Date(),
      verified: true,
    }).map((x) => x.code);

    expect(blockers).toEqual(expect.arrayContaining(["invalid-status", "deleted", "missing-owner", "already-verified"]));
  });

  it("blocks incomplete pricing, listing details and direct payee information", () => {
    const blockers = getVenuePublicationBlockers({
      ...candidate,
      price: "0",
      priceUnit: null,
      address: null,
      description: "",
      coverImage: null,
      images: [],
      ownerPhone: null,
      hostUpiId: null,
    }).map((x) => x.code);

    expect(blockers).toEqual(expect.arrayContaining([
      "price", "price-unit", "address", "description", "cover-image", "gallery", "owner-phone", "host-upi",
    ]));
  });

  it("allows a public listing only when published, reviewed, owned, priced and not deleted", () => {
    const published = { status: "published", verified: true, ownerUid: "host_uid_123", deletedAt: null, listingType: "Venue", price: "25000", priceUnit: "per_event" };
    expect(isPubliclyBookableVenue(published)).toBe(true);
    expect(isPubliclyBookableVenue({ ...published, verified: false })).toBe(false);
    expect(isPubliclyBookableVenue({ ...published, ownerUid: null })).toBe(false);
    expect(isPubliclyBookableVenue({ ...published, deletedAt: new Date() })).toBe(false);
    expect(isPubliclyBookableVenue({ ...published, priceUnit: null })).toBe(false);
    expect(isPubliclyBookableVenue({ ...published, price: "0" })).toBe(false);
    expect(isPubliclyBookableVenue({ ...published, listingType: "Stay", priceUnit: "per_event" })).toBe(false);
    expect(isPubliclyBookableVenue({ ...published, listingType: "Stay", priceUnit: "per_night" })).toBe(true);
    expect(isPubliclyBookableVenue({ ...published, listingType: "Venue", priceUnit: "per_night" })).toBe(false);
  });
});
