import { describe, expect, it } from "vitest";
import {
  getPublicBlogBySlug,
  getPublicVenueBySlug,
} from "./publicDetailResources";

type BlogLookup = NonNullable<Parameters<typeof getPublicBlogBySlug>[1]>;
type BlogLookup = NonNullable<Parameters<typeof getPublicBlogBySlug>[1]>;
type BlogRow = NonNullable<Awaited<ReturnType<BlogLookup>>>;

function blogRow(
  status: BlogRow["status"] = "published",
  deletedAt: BlogRow["deletedAt"] = null,
): BlogRow {
  return { status, deletedAt } as unknown as BlogRow;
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
    const lookup: BlogLookup = async () => { throw failure; };

    await expect(getPublicBlogBySlug("article", lookup)).rejects.toBe(failure);
  });
});
