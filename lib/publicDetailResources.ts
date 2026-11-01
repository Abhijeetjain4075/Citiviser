import { getBlogBySlug } from "@/db/repo/blogs";
import { getVenueBySlug } from "@/db/repo/venues";

/**
 * Resolve a blog article for an unauthenticated public detail route.
 *
 * Deliberately does not catch database errors: null means the row is genuinely
 * absent or not public, while a rejected lookup means the data source failed.
 */
export async function getPublicBlogBySlug(
  slug: string,
  lookup: typeof getBlogBySlug = getBlogBySlug,
) {
  const blog = await lookup(slug);
  if (!blog || blog.status !== "published" || blog.deletedAt) return null;
  return blog;
}

/**
 * Resolve a venue for a public detail route. Legacy unclaimed rows may render
 * their claim page, but remain non-bookable in the page's separate state gate.
 * Soft-deleted rows are never returned, even if their status drifted.
 */
export async function getPublicVenueBySlug(
  slug: string,
  lookup: typeof getVenueBySlug = getVenueBySlug,
) {
  const venue = await lookup(slug);
  if (
    !venue ||
    (venue.status !== "published" && venue.status !== "unclaimed") ||
    venue.deletedAt
  ) {
    return null;
  }
  return venue;
}
