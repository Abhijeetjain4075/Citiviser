import { describe, expect, it } from "vitest";
import {
  getPublicBlogBySlug,
  getPublicVenueBySlug,
} from "./publicDetailResources";

type BlogLookup = NonNullable<Parameters<typeof getPublicBlogBySlug>[1]>;
type VenueLookup = NonNullable<Parameters<typeof getPublicVenueBySlug>[1]>;
type BlogRow = NonNullable<Awaited<ReturnType<BlogLookup>>>;
type VenueRow = NonNullable<Awaited<ReturnType<VenueLookup>>>;

function blogRow(
  status: BlogRow["status"] = "published",
  deletedAt: BlogRow["deletedAt"] = null,
): BlogRow {
  return { status, deletedAt } as unknown as BlogRow;
}

function venueRow(overrides: Partial<Record<string, unknown>> = {}): VenueRow {
  return {
    status: "published",
    listingType: "Venue",
    verified: true,
    isClaimed: true,
    price: 25000,
    priceUnit: "event",
    ...overrides,
  } as unknown as VenueRow;
}

function lookupFor(row: VenueRow | null): VenueLookup {
  return async () => row;
}

describe("public detail resource visibility", () => {
  it("returns published blogs", async () => {
    const row = blogRow();
    await expect(getPublicBlogBySlug("published-article", async () => row)).resolves.toBe(row);
  });

  it("hides missing, unpublished, and soft-deleted blogs", async () => {
    await expect(getPublicBlogBySlug("missing", async () => null)).resolves.toBeNull();
    await expect(getPublicBlogBySlug("draft", async () => blogRow("draft"))).resolves.toBeNull();
    await expect(
      getPublicBlogBySlug("deleted", async () => blogRow("published", new Date())),
    ).resolves.toBeNull();
  });

  it("propagates blog database failures instead of disguising them as 404s", async () => {
    const failure = new Error("database unavailable");
    await expect(getPublicBlogBySlug("article", async () => { throw failure; })).rejects.toBe(failure);
  });

  it("returns an eligible public venue", async () => {
    const row = venueRow();
    await expect(getPublicVenueBySlug("verified-venue", lookupFor(row))).resolves.toBe(row);
  });

  it("keeps an ownerless legacy row only as a non-bookable claim page", async () => {
    const row = venueRow({ isClaimed: false, verified: false, price: null, priceUnit: null });
    await expect(getPublicVenueBySlug("legacy-venue", lookupFor(row))).resolves.toBe(row);
  });

  it.each([
    ["unverified", { verified: false }],
    ["missing verification", { verified: undefined }],
    ["wrong listing type", { listingType: "Other" }],
    ["pending", { status: "pending" }],
    ["rejected", { status: "rejected" }],
    ["suspended", { status: "suspended" }],
  ])("hides a claimed venue that is %s", async (_name, overrides) => {
    const row = venueRow(overrides);
    await expect(getPublicVenueBySlug("venue", lookupFor(row))).resolves.toBeNull();
  });

  it.each([
    ["missing price", { price: null }],
    ["zero price", { price: 0 }],
    ["missing unit", { priceUnit: null }],
    ["unknown unit", { priceUnit: "month" }],
  ])("keeps a claimed quote-led venue that is %s", async (_name, overrides) => {
    const row = venueRow(overrides);
    await expect(getPublicVenueBySlug("venue", lookupFor(row))).resolves.toBe(row);
  });

  it("hides missing venues and propagates failures (the repository excludes deleted rows)", async () => {
    await expect(getPublicVenueBySlug("missing", async () => null)).resolves.toBeNull();

    const failure = new Error("database unavailable");
    await expect(
      getPublicVenueBySlug("venue", async () => { throw failure; }),
    ).rejects.toBe(failure);
  });
});
