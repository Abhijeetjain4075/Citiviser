/**
 * One server-side rule for whether a listing may be exposed as bookable public
 * inventory. A published status alone is not a trust decision.
 *
 * "verified" here means an administrator recorded a host-authority review.
 * It does not certify physical condition, photos, amenities, prices,
 * availability, safety, or the accuracy of host-supplied claims.
 */
export interface VenuePublicationState {
  status?: string | null;
  ownerUid?: string | null;
  verified?: boolean | null;
  deletedAt?: Date | string | null;
}

export function isVenuePubliclyBookable(state: VenuePublicationState): boolean {
  return (
    state.status === "published" &&
    typeof state.ownerUid === "string" &&
    state.ownerUid.trim().length > 0 &&
    state.verified === true &&
    state.deletedAt === null
  );
}
