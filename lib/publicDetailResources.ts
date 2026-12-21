import { getBlogBySlug } from "@/db/repo/blogs";
import { getPublicVenuePageBySlug } from "@/db/repo/venues";
import {
  isLegacyClaimOnlyPublicDetail,
  isVerifiedHostOwnedPublicDetail,
} from "@/lib/venueVisibility";

type BlogRow = NonNullable<Awaited<ReturnType<typeof getBlogBySlug>>>;
type VenueRow = NonNullable<Awaited<ReturnType<typeof getPublicVenuePageBySlug>>>;
type BlogLookup = (slug: string) => Promise<BlogRow | null>;
type VenueLookup = (slug: string) => Promise<VenueRow | null>;

/**
 * Resolve a blog article for an unauthenticated public detail route.
 *
 * Deliberately does not catch database errors: null means the row is genuinely
 * absent or not public, while a rejected lookup means the data source failed.
 */
export async function getPublicBlogBySlug(
  slug: string,
  lookup: BlogLookup = getBlogBySlug,
) {
  const blog = await lookup(slug);
  if (!blog || blog.status !== "published" || blog.deletedAt) return null;
  return blog;
}

/**
 * Resolve a venue for a public detail route.
 *
 * Quote-eligible listings must satisfy the canonical predicate in
 * lib/venueVisibility.ts. Ownerless legacy rows may still render a claim page,
 * but they are never public inventory, never bookable, and never indexed.
 * Pending, rejected, deleted and incomplete listings fail closed.
 */
export async function getPublicVenueBySlug(
  slug: string,
  lookup: VenueLookup = getPublicVenuePageBySlug,
) {
  const venue = await lookup(slug);
  if (!venue) return null;
  if (
    !isVerifiedHostOwnedPublicDetail(venue) &&
    !isLegacyClaimOnlyPublicDetail(venue)
  ) {
    return null;
  }
  return venue;
}
