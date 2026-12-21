import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/site", () => ({ getBaseUrl: () => "https://citiviser.test" }));
vi.mock("@/lib/cover", () => ({ resolveCover: () => "/logo.png" }));
vi.mock("@/db/repo/blogs", () => ({ listPublishedBlogs: vi.fn() }));
vi.mock("@/db/repo/venues", () => ({ listPublicVenues: vi.fn() }));

import { listPublishedBlogs } from "@/db/repo/blogs";
import { listPublicVenues } from "@/db/repo/venues";
import { GET } from "./route";

describe("RSS feed", () => {
  afterEach(() => vi.clearAllMocks());

  it("includes only canonical public inventory and never serializes host private fields", async () => {
    vi.mocked(listPublishedBlogs).mockResolvedValue([] as never);
    vi.mocked(listPublicVenues).mockResolvedValue([{
      id: "venue-1",
      slug: "verified-venue",
      propertyName: "Verified venue",
      propertyType: "Banquet Hall",
      listingType: "Venue",
      city: "Jaipur",
      state: "Rajasthan",
      price: 25000,
      priceUnit: "event",
      minGuestCapacity: 50,
      maxGuestCapacity: 500,
      coverImage: null,
      images: [],
      amenities: [],
      shortDesc: "Public description",
      cancellationPolicy: "Moderate",
      verified: true,
      featured: false,
      status: "published",
      createdAt: new Date("2026-01-01T00:00:00Z"),
      updatedAt: new Date("2026-01-02T00:00:00Z"),
      rating: null,
      // A hostile/buggy projection would carry these. The feed must ignore them.
      ownerUid: "host-secret",
      ownerEmail: "host@example.test",
      ownerPhone: "+919000000000",
      hostUpiId: "host@upi",
      address: "Private street",
      pincode: "302001",
    }] as never);

    const response = await GET();
    const xml = await response.text();

    expect(response.status).toBe(200);
    expect(xml).toContain("/venues/verified-venue");
    expect(xml).toContain("Public description");
    for (const secret of ["host-secret", "host@example.test", "+919000000000", "host@upi", "Private street", "302001"]) {
      expect(xml).not.toContain(secret);
    }
  });

  it("does not call a looser venue query", async () => {
    vi.mocked(listPublishedBlogs).mockResolvedValue([] as never);
    vi.mocked(listPublicVenues).mockResolvedValue([] as never);
    await GET();
    expect(listPublicVenues).toHaveBeenCalledWith({ limit: 100 });
  });
});
