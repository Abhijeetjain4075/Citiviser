/**
 * Shared claimability predicate for legacy catalog rows.
 *
 * Legacy records may be "published" while ownerless because the older
 * discovery pipeline imported them before the current host-claim flow.
 * They are never guest-bookable until ownership and publication review.
 */
export interface VenueClaimState {
  status?: string | null;
  ownerUid?: string | null;
  deletedAt?: Date | string | null;
}

export function isVenueClaimable(state: VenueClaimState): boolean {
  return state.ownerUid === null &&
    state.deletedAt === null &&
    (state.status === "unclaimed" || state.status === "published");
}
