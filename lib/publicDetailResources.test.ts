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
  overrides: Partial<VenueRow> = {},
): VenueRow {
  return {
    status,
    deletedAt,
    verified: status === "published",
    ownerUid: status === "published" ? "canonical-host-123" : null,
    price: "25000",
    priceUnit: "per_event",
    ...overrides,
  } as unknown as VenueRow;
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

  it("allows only reviewed, owned, priced published venues plus non-bookable unclaimed claim pages", async () => {
    const published = venueRow("published");
    const unclaimed = venueRow("unclaimed");
    const publishedLookup: VenueLookup = async () => published;
    const unclaimedLookup: VenueLookup = async () => unclaimed;
    const canonicalHost: Parameters<typeof getPublicVenueBySlug>[2] = async () => undefined;

    await expect(getPublicVenueBySlug("published-venue", publishedLookup, canonicalHost)).resolves.toBe(published);
    await expect(getPublicVenueBySlug("unclaimed-venue", unclaimedLookup)).resolves.toBe(unclaimed);
  });

  it.each([
    { verified: false },
    { ownerUid: null },
    { priceUnit: null },
    { price: "0" },
    { deletedAt: new Date() },
  ])("hides published detail records that do not satisfy publication eligibility", async (overrides) => {
    const lookup: VenueLookup = async () => venueRow("published", null, overrides);
    const canonicalHost: Parameters<typeof getPublicVenueBySlug>[2] = async () => undefined;

    await expect(getPublicVenueBySlug("ineligible", lookup, canonicalHost)).resolves.toBeNull();
  });

  it("fails closed when the current owner profile is not a canonical active host", async () => {
    const lookup: VenueLookup = async () => venueRow("published");
    const invalidHost: Parameters<typeof getPublicVenueBySlug>[2] = async () => {
      throw new Error("not a host");
    };

    await expect(getPublicVenueBySlug("published", lookup, invalidHost)).rejects.toThrow(/not a host/i);
  });

  it("hides missing, non-public, and soft-deleted venues", async () => {
    const missing: VenueLookup = async () => null;
    const pending: VenueLookup = async () => venueRow("pending");
    const deleted: VenueLookup = async () => venueRow("published", new Date());

    await expect(getPublicVenueBySlug("missing", missing)).resolves.toBeNull();
    await expect(getPublicVenueBySlug("pending", pending)).resolves.toBeNull();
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
