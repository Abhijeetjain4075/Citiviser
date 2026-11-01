import { describe, expect, it } from "vitest";
import { getBlogBySlug } from "@/db/repo/blogs";
import { getVenueBySlug } from "@/db/repo/venues";
import {
  getPublicBlogBySlug,
  getPublicVenueBySlug,
} from "./publicDetailResources";

type BlogRow = NonNullable<Awaited<ReturnType<typeof getBlogBySlug>>>;
type VenueRow = NonNullable<Awaited<ReturnType<typeof getVenueBySlug>>>;

function blogRow(
  status: BlogRow["status"] = "published",
  deletedAt: BlogRow["deletedAt"] = null,
): BlogRow {
  return { status, deletedAt } as unknown as BlogRow;
}

function venueRow(
  status: VenueRow["status"] = "published",
  deletedAt: VenueRow["deletedAt"] = null,
): VenueRow {
  return { status, deletedAt } as unknown as VenueRow;
}

describe("public detail resource visibility", () => {
  it("returns published blogs", async () => {
    const row = blogRow();
    const lookup: typeof getBlogBySlug = async () => row;

    await expect(getPublicBlogBySlug("published-article", lookup)).resolves.toBe(row);
  });

  it("hides missing, unpublished, and soft-deleted blogs", async () => {
    const missing: typeof getBlogBySlug = async () => null;
    const draft: typeof getBlogBySlug = async () => blogRow("draft");
    const deleted: typeof getBlogBySlug = async () => blogRow("published", new Date());

    await expect(getPublicBlogBySlug("missing", missing)).resolves.toBeNull();
    await expect(getPublicBlogBySlug("draft", draft)).resolves.toBeNull();
    await expect(getPublicBlogBySlug("deleted", deleted)).resolves.toBeNull();
  });

  it("propagates blog database failures instead of disguising them as 404s", async () => {
    const failure = new Error("database unavailable");
    const lookup: typeof getBlogBySlug = async () => {
      throw failure;
    };

    await expect(getPublicBlogBySlug("article", lookup)).rejects.toBe(failure);
  });

  it("allows published and unclaimed venues, without making unclaimed rows bookable", async () => {
    const published = venueRow("published");
    const unclaimed = venueRow("unclaimed");
    const publishedLookup: typeof getVenueBySlug = async () => published;
    const unclaimedLookup: typeof getVenueBySlug = async () => unclaimed;

    await expect(getPublicVenueBySlug("published-venue", publishedLookup)).resolves.toBe(published);
    await expect(getPublicVenueBySlug("unclaimed-venue", unclaimedLookup)).resolves.toBe(unclaimed);
  });

  it("hides missing, non-public, and soft-deleted venues", async () => {
    const missing: typeof getVenueBySlug = async () => null;
    const pending: typeof getVenueBySlug = async () => venueRow("pending");
    const deleted: typeof getVenueBySlug = async () => venueRow("published", new Date());

    await expect(getPublicVenueBySlug("missing", missing)).resolves.toBeNull();
    await expect(getPublicVenueBySlug("pending", pending)).resolves.toBeNull();
    await expect(getPublicVenueBySlug("deleted", deleted)).resolves.toBeNull();
  });

  it("propagates venue database failures instead of disguising them as 404s", async () => {
    const failure = new Error("database unavailable");
    const lookup: typeof getVenueBySlug = async () => {
      throw failure;
    };

    await expect(getPublicVenueBySlug("venue", lookup)).rejects.toBe(failure);
  });
});
