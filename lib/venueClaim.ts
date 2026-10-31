/**
 * Single source of truth for whether an ownerless listing can enter the claim
 * workflow. "published" ownerless rows exist from the legacy/scraped catalog;
 * they must be re-claimed through moderation, never treated as bookable.
 *
 * Missing fields fail closed so API projection mistakes cannot make a row
 * claimable by default.
 */
export interface VenueClaimState {
  status?: string | null;
  ownerUid?: string | null;
  deletedAt?: Date | string | null;
}

export function isVenueClaimable(state: VenueClaimState): boolean {
  return (
    state.ownerUid === null &&
    state.deletedAt === null &&
    (state.status === "unclaimed" || state.status === "published")
  );
}
