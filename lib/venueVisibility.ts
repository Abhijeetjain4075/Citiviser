/**
 * The single application-level visibility contract for public venue pages.
 *
 * A public listing must be published, explicitly verified by an administrator,
 * owned by a non-empty host identity, and not soft-deleted. Legacy ownerless
 * imports remain eligible only for their non-bookable claim/detail experience.
 */
export interface VenueVisibilityState {
  status: string | null;
  listingType?: string | null;
  verified?: unknown;
  ownerUid?: string | null;
  deletedAt?: Date | string | null;
}

export function isVerifiedHostOwnedPublishedVenue(
  venue: VenueVisibilityState,
): boolean {
  return venue.status === "published" &&
    (venue.listingType === "Venue" || venue.listingType === "Stay") &&
    venue.verified === true &&
    typeof venue.ownerUid === "string" &&
    venue.ownerUid.trim().length > 0 &&
    venue.deletedAt === null;
}

export function isLegacyClaimPageVenue(
  venue: VenueVisibilityState,
): boolean {
  return (venue.status === "unclaimed" || venue.status === "published") &&
    venue.ownerUid === null &&
    venue.deletedAt === null;
}

export interface PublicVenueDetailVisibilityState {
  status: string | null;
  listingType?: string | null;
  verified?: unknown;
  isClaimed?: unknown;
}

/**
 * Client-safe detail gate. The repository query independently enforces
 * deleted_at IS NULL and the same status/type/owner predicate.
 */
export function isVerifiedHostOwnedPublicDetail(
  venue: PublicVenueDetailVisibilityState,
): boolean {
  return venue.status === "published" &&
    (venue.listingType === "Venue" || venue.listingType === "Stay") &&
    venue.verified === true &&
    venue.isClaimed === true;
}

export function isLegacyClaimOnlyPublicDetail(
  venue: PublicVenueDetailVisibilityState,
): boolean {
  return (venue.status === "published" || venue.status === "unclaimed") &&
    (venue.listingType === "Venue" || venue.listingType === "Stay") &&
    venue.isClaimed === false;
}
