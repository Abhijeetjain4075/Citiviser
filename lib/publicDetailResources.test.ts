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

function venueRow(
  status: VenueRow["status"] = "published",
  deletedAt: VenueRow["deletedAt"] = null,
  verified = false,
  ownerUid: string | null = null,
  listingType: VenueRow["listingType"] = "Venue",
): VenueRow {
  return { status, deletedAt, verified, ownerUid, listingType } as unknown as VenueRow;
}

describe("public detail resource visibility", () => {
  it("returns published blogs", async () => {
    const row = blogRow();
    const lookup: BlogLookup = async () => row;

    await expect(getPublicBlogBySlug("published-article", lookup)).resolves.toBe(row);
  });

  it("hides missing, unpublished, and soft-deleted blogs", async () => {
    const missing: BlogLookup = async () => null;
    const draft: BlogLookup = async () => blogRow("draft");
    const deleted: BlogLookup = async () => blogRow("published", new Date());

    await expect(getPublicBlogBySlug("missing", missing)).resolves.toBeNull();
    await expect(getPublicBlogBySlug("draft", draft)).resolves.toBeNull();
    await expect(getPublicBlogBySlug("deleted", deleted)).resolves.toBeNull();
  });

  it("propagates blog database failures instead of disguising them as 404s", async () => {
    const failure = new Error("database unavailable");
    const lookup: BlogLookup = async () => {
      throw failure;
    };

    await expect(getPublicBlogBySlug("article", lookup)).rejects.toBe(failure);
  });

  it("allows only verified host-owned published listings into public detail", async () => {
    const published = venueRow("published", null, true, "host-uid", "Stay");
    const publishedLookup: VenueLookup = async () => published;

    await expect(getPublicVenueBySlug("published-venue", publishedLookup)).resolves.toBe(published);
  });

  it("preserves legacy ownerless records only as claim-page resources", async () => {
    const publishedOwnerless = venueRow("published", null, false, null);
    const unclaimed = venueRow("unclaimed", null, false, null);
    const publishedLookup: VenueLookup = async () => publishedOwnerless;
    const unclaimedLookup: VenueLookup = async () => unclaimed;

    await expect(getPublicVenueBySlug("published-claim", publishedLookup)).resolves.toBe(publishedOwnerless);
    await expect(getPublicVenueBySlug("unclaimed-claim", unclaimedLookup)).resolves.toBe(unclaimed);
  });

  it("hides missing, non-public, and soft-deleted venues", async () => {
    const missing: VenueLookup = async () => null;
    const pending: VenueLookup = async () => venueRow("pending");
    const unverifiedOwned: VenueLookup = async () => venueRow("published", null, false, "host-uid");
    const invalidListingType: VenueLookup = async () => venueRow("published", null, true, "host-uid", "Unknown" as VenueRow["listingType"]);
    const ownerlessUnclaimedStateMismatch: VenueLookup = async () => venueRow("unclaimed", null, false, "host-uid");
    const deleted: VenueLookup = async () => venueRow("published", new Date(), true, "host-uid");

    await expect(getPublicVenueBySlug("missing", missing)).resolves.toBeNull();
    await expect(getPublicVenueBySlug("pending", pending)).resolves.toBeNull();
    await expect(getPublicVenueBySlug("unverified", unverifiedOwned)).resolves.toBeNull();
    await expect(getPublicVenueBySlug("invalid-listing-type", invalidListingType)).resolves.toBeNull();
    await expect(getPublicVenueBySlug("state-mismatch", ownerlessUnclaimedStateMismatch)).resolves.toBeNull();
    await expect(getPublicVenueBySlug("deleted", deleted)).resolves.toBeNull();
  });

  it("propagates venue database failures instead of disguising them as 404s", async () => {
    const failure = new Error("database unavailable");
    const lookup: VenueLookup = async () => {
      throw failure;
    };

    await expect(getPublicVenueBySlug("venue", lookup)).rejects.toBe(failure);
  });
});
