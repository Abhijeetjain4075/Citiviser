/**
 * The single public visibility contract for venue and stay listings.
 *
 * A record is public inventory only when every condition below is true. Any
 * missing fact fails closed:
 *   - status is `published`;
 *   - listing type is `Venue` or `Stay`;
 *   - `verified` is true. It is set only by the admin action
 *     `setVenueVerified`, which requires a written reason (>= 8 chars) and
 *     writes a transactional audit entry. AI text never sets it.
 *   - the owner is a non-empty identity. A non-null UID alone is not proof of
 *     property ownership, so `verified` must also hold. Ownerless legacy rows
 *     are not public inventory; they may keep a claim page only.
 *   - the row is not soft-deleted.
 *
 * Price, price unit, capacity and availability are NOT part of this
 * predicate. Citiviser is quote-led: a host may quote after an inquiry, so a
 * missing price or unit stays UNKNOWN and the listing remains discoverable.
 * They become required only for price comparison, price filtering, price
 * sorting and any transaction that depends on a published numeric rate — see
 * `hasKnownPublicPrice`.
 *
 * The same rules are applied by the repository SQL in db/repo/venues.ts, the
 * API, the detail route, sitemap, feeds, IndexNow, search and the AI tools.
 * The SQL copy exists because the database must filter before it transfers
 * rows; this copy gates objects that are already in memory (page props, test
 * fixtures, MCP rows). Both are tested against the same truth table.
 */
import { getPriceUnitLabel, parsePublicPrice } from "./pricing";

export interface PublicVenueVisibilityState {
  status: string | null;
  listingType?: string | null;
  verified?: unknown;
  ownerUid?: string | null;
  deletedAt?: Date | string | null;
  price?: unknown;
  priceUnit?: string | null;
}

export function isPublicVenueEligible(
  venue: PublicVenueVisibilityState,
): boolean {
  return venue.status === "published" &&
    (venue.listingType === "Venue" || venue.listingType === "Stay") &&
    venue.verified === true &&
    typeof venue.ownerUid === "string" &&
    venue.ownerUid.trim().length > 0 &&
    venue.deletedAt === null;
}

/**
 * A price may be compared, filtered, sorted or used in a calculation only
 * when both a positive amount and a supported unit are known. Unknown price
 * never matches a maximum or minimum budget.
 */
export function hasKnownPublicPrice(venue: {
  price?: unknown;
  priceUnit?: string | null;
}): boolean {
  return parsePublicPrice(venue.price) !== null &&
    getPriceUnitLabel(venue.priceUnit) !== null;
}

/**
 * A public detail row is quote-eligible only when the repository marked it as
 * claimed and it satisfies the canonical predicate. Price is not required: the
 * booking card shows "Price on host quote" when the rate is unknown.
 */
export interface PublicVenueDetailVisibilityState {
  status: string | null;
  listingType?: string | null;
  verified?: unknown;
  isClaimed?: unknown;
  price?: unknown;
  priceUnit?: string | null;
}

export function isVerifiedHostOwnedPublicDetail(
  venue: PublicVenueDetailVisibilityState,
): boolean {
  if (venue.isClaimed !== true) return false;
  // The repository derived isClaimed from a non-empty owner. The owner UID
  // itself is deliberately not part of the browser-safe row, so it is supplied
  // here as a stable placeholder rather than the real identity.
  return isPublicVenueEligible({
    status: venue.status,
    listingType: venue.listingType,
    verified: venue.verified,
    ownerUid: "claimed",
    deletedAt: null,
  });
}

export interface LegacyClaimPageState {
  status: string | null;
  listingType?: string | null;
  ownerUid?: string | null;
  deletedAt?: Date | string | null;
}

/**
 * Ownerless legacy rows may render a claim page. They are never public
 * inventory, never bookable, never indexed, and never appear in feeds.
 */
export function isLegacyClaimPageVenue(venue: LegacyClaimPageState): boolean {
  return (venue.status === "unclaimed" || venue.status === "published") &&
    (venue.listingType === "Venue" || venue.listingType === "Stay") &&
    venue.ownerUid === null &&
    venue.deletedAt === null;
}

export function isLegacyClaimOnlyPublicDetail(
  venue: PublicVenueDetailVisibilityState,
): boolean {
  return (venue.status === "unclaimed" || venue.status === "published") &&
    (venue.listingType === "Venue" || venue.listingType === "Stay") &&
    venue.isClaimed === false;
}
