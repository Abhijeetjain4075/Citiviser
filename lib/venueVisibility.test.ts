import { describe, expect, it } from "vitest";
import {
  isLegacyClaimPageVenue,
  isVerifiedHostOwnedPublishedVenue,
  isLegacyClaimOnlyPublicDetail,
  isVerifiedHostOwnedPublicDetail,
  type VenueVisibilityState,
} from "./venueVisibility";

const rejectedStates: Array<{ name: string; state: VenueVisibilityState }> = [
  { name: "unverified", state: { status: "published", listingType: "Venue", verified: false, ownerUid: "host-123", deletedAt: null } },
  { name: "missing verification flag", state: { status: "published", listingType: "Venue", ownerUid: "host-123", deletedAt: null } },
  { name: "unclaimed", state: { status: "unclaimed", verified: true, ownerUid: null, deletedAt: null } },
  { name: "empty owner", state: { status: "published", verified: true, ownerUid: "   ", deletedAt: null } },
  { name: "missing owner", state: { status: "published", verified: true, ownerUid: null, deletedAt: null } },
  { name: "soft deleted", state: { status: "published", verified: true, ownerUid: "host-123", deletedAt: new Date() } },
  { name: "missing deletion state", state: { status: "published", verified: true, ownerUid: "host-123" } },
  { name: "pending", state: { status: "pending", listingType: "Venue", verified: true, ownerUid: "host-123", deletedAt: null } },
  { name: "invalid listing type", state: { status: "published", listingType: "Unknown", verified: true, ownerUid: "host-123", deletedAt: null } },
  { name: "missing listing type", state: { status: "published", verified: true, ownerUid: "host-123", deletedAt: null } },
];

describe("venue visibility policy", () => {
  it("allows a published, verified, host-owned, non-deleted listing", () => {
    expect(isVerifiedHostOwnedPublishedVenue({
      status: "published",
      listingType: "Stay",
      verified: true,
      ownerUid: "host-123",
      deletedAt: null,
    })).toBe(true);
  });

  it.each(rejectedStates)("fails closed for $name", ({ state }) => {
    expect(isVerifiedHostOwnedPublishedVenue(state)).toBe(false);
  });

  it.each([
    { name: "ownerless published legacy import", status: "published" },
    { name: "explicit unclaimed legacy import", status: "unclaimed" },
  ])("preserves $name only as a claim-page resource", ({ status }) => {
    expect(isLegacyClaimPageVenue({
      status,
      verified: false,
      ownerUid: null,
      deletedAt: null,
    })).toBe(true);
  });

  it("does not turn host-owned, deleted, or pending rows into claim pages", () => {
    expect(isLegacyClaimPageVenue({
      status: "published", ownerUid: "host-123", deletedAt: null,
    })).toBe(false);
    expect(isLegacyClaimPageVenue({
      status: "unclaimed", ownerUid: null, deletedAt: new Date(),
    })).toBe(false);
    expect(isLegacyClaimPageVenue({
      status: "pending", ownerUid: null, deletedAt: null,
    })).toBe(false);
    expect(isLegacyClaimPageVenue({
      status: "published", ownerUid: null,
    })).toBe(false);
  });
});


describe("public venue detail visibility", () => {
  it("allows only verified host-owned published Venue and Stay details to request quotes", () => {
    expect(isVerifiedHostOwnedPublicDetail({
      status: "published", listingType: "Venue", verified: true, isClaimed: true,
    })).toBe(true);
    expect(isVerifiedHostOwnedPublicDetail({
      status: "published", listingType: "Stay", verified: true, isClaimed: true,
    })).toBe(true);
  });

  it.each([
    { status: "published", listingType: "Venue", verified: false, isClaimed: true },
    { status: "published", listingType: "Venue", verified: true, isClaimed: false },
    { status: "unclaimed", listingType: "Venue", verified: true, isClaimed: true },
    { status: "published", listingType: "Unknown", verified: true, isClaimed: true },
    { status: "pending", listingType: "Stay", verified: true, isClaimed: true },
  ])("fails closed for an invalid public quote state: %o", (state) => {
    expect(isVerifiedHostOwnedPublicDetail(state)).toBe(false);
  });

  it("preserves ownerless published/unclaimed records only in the claim-only state", () => {
    expect(isLegacyClaimOnlyPublicDetail({
      status: "published", listingType: "Venue", isClaimed: false,
    })).toBe(true);
    expect(isLegacyClaimOnlyPublicDetail({
      status: "unclaimed", listingType: "Stay", isClaimed: false,
    })).toBe(true);
    expect(isLegacyClaimOnlyPublicDetail({
      status: "published", listingType: "Venue", isClaimed: true,
    })).toBe(false);
  });
});
