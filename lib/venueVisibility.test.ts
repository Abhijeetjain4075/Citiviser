import { describe, expect, it } from "vitest";
import {
  isLegacyClaimPageVenue,
  isVerifiedHostOwnedPublishedVenue,
} from "./venueVisibility";

describe("venue visibility policy", () => {
  it("allows a published, verified, host-owned, non-deleted listing", () => {
    expect(isVerifiedHostOwnedPublishedVenue({
      status: "published",
      verified: true,
      ownerUid: "host-123",
      deletedAt: null,
    })).toBe(true);
  });

  it.each([
    ["unverified", { status: "published", verified: false, ownerUid: "host-123", deletedAt: null }],
    ["missing verification flag", { status: "published", ownerUid: "host-123", deletedAt: null }],
    ["unclaimed", { status: "unclaimed", verified: true, ownerUid: null, deletedAt: null }],
    ["empty owner", { status: "published", verified: true, ownerUid: "   ", deletedAt: null }],
    ["missing owner", { status: "published", verified: true, ownerUid: null, deletedAt: null }],
    ["soft deleted", { status: "published", verified: true, ownerUid: "host-123", deletedAt: new Date() }],
    ["pending", { status: "pending", verified: true, ownerUid: "host-123", deletedAt: null }],
  ])("fails closed for %s", (_label, state) => {
    expect(isVerifiedHostOwnedPublishedVenue(state)).toBe(false);
  });

  it.each([
    ["ownerless published legacy import", "published"],
    ["explicit unclaimed legacy import", "unclaimed"],
  ])("preserves %s only as a claim-page resource", (_label, status) => {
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
  });
});
