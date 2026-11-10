import { getBlogBySlug } from "@/db/repo/blogs";
import { getVenueBySlug } from "@/db/repo/venues";
import { isPubliclyBookableVenue } from "@/lib/venuePublication";
import { assertCanonicalActiveHostProfile } from "@/lib/hostRole";

type BlogRow = NonNullable<Awaited<ReturnType<typeof getBlogBySlug>>>;
type VenueRow = NonNullable<Awaited<ReturnType<typeof getVenueBySlug>>>;
type BlogLookup = (slug: string) => Promise<BlogRow | null>;
type VenueLookup = (slug: string) => Promise<VenueRow | null>;
type HostProfileLookup = (uid: string) => Promise<void>;

async function validatePublicHost(uid: string): Promise<void> {
  await assertCanonicalActiveHostProfile(uid);
}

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
 * Resolve a venue for a public detail route. Legacy unclaimed rows may render
 * their claim page, but remain non-bookable in the page's separate state gate.
 * Soft-deleted rows are never returned, even if their status drifted.
 */
export async function getPublicVenueBySlug(
  slug: string,
  lookup: VenueLookup = getVenueBySlug,
  hostProfileLookup: HostProfileLookup = validatePublicHost,
) {
  const venue = await lookup(slug);
  if (!venue || venue.deletedAt) return null;
  // Legacy unclaimed rows may render a non-bookable claim page. Published
  // details must pass exactly the same ownership/verification/price contract
  // used by the directory and marketplace actions.
  if (venue.status === "unclaimed") return venue;
  if (!isPubliclyBookableVenue(venue) || !venue.ownerUid) return null;
  await hostProfileLookup(venue.ownerUid);
  return venue;
}
