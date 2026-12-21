import { describe, expect, it } from "vitest";
import {
  hasKnownPublicPrice,
  isLegacyClaimOnlyPublicDetail,
  isLegacyClaimPageVenue,
  isPublicVenueEligible,
  isVerifiedHostOwnedPublicDetail,
  type PublicVenueVisibilityState,
} from "./venueVisibility";

const statuses = ["published", "pending", "rejected", "suspended", "deleted", "unclaimed", "", undefined] as const;
const verifiedValues = [true, false, undefined, null, "true", 1] as const;
const owners = ["host-123", "  host-123  ", "", "   ", null, undefined, 42] as const;
const deletedValues = [null, new Date("2026-01-01T00:00:00Z"), "2026-01-01T00:00:00Z", undefined] as const;
const types = ["Venue", "Stay", "venue", "Other", "", null, undefined] as const;

function expectedEligible(state: PublicVenueVisibilityState): boolean {
  return state.status === "published" &&
    (state.listingType === "Venue" || state.listingType === "Stay") &&
    state.verified === true &&
    typeof state.ownerUid === "string" && state.ownerUid.trim().length > 0 &&
    state.deletedAt === null;
}

describe("canonical public venue eligibility", () => {
  it("allows a published, verified, owner-controlled, live Venue/Stay", () => {
    expect(isPublicVenueEligible({
      status: "published",
      listingType: "Venue",
      verified: true,
      ownerUid: "host-123",
      deletedAt: null,
    })).toBe(true);
  });

  it("covers every lifecycle, ownership, verification and type combination", () => {
    let allowed = 0;
    let rejected = 0;
    for (const status of statuses) {
      for (const verified of verifiedValues) {
        for (const ownerUid of owners) {
          for (const deletedAt of deletedValues) {
            for (const listingType of types) {
              const state = { status, verified, ownerUid, deletedAt, listingType } as PublicVenueVisibilityState;
              const expected = expectedEligible(state);
              expect(isPublicVenueEligible(state), JSON.stringify(state)).toBe(expected);
              if (expected) allowed++;
              else rejected++;
            }
          }
        }
      }
    }
    expect(allowed).toBeGreaterThan(0);
    expect(rejected).toBeGreaterThan(allowed);
  });

  it("treats a malformed or non-boolean verification value as unverified", () => {
    const base = {
      status: "published" as const,
      listingType: "Venue" as const,
      ownerUid: "host-123",
      deletedAt: null,
    };
    for (const verified of ["true", "yes", 1, 0, null, undefined]) {
      expect(isPublicVenueEligible({ ...base, verified })).toBe(false);
    }
  });

  it("does not require a price or a price unit (quote-led inventory)", () => {
    const base: PublicVenueVisibilityState = {
      status: "published",
      listingType: "Venue",
      verified: true,
      ownerUid: "host-123",
      deletedAt: null,
    };
    for (const price of [null, undefined, "", "0", "-5", "abc", 25000, "25000.00"]) {
      for (const priceUnit of [null, undefined, "", "month", "per_event"]) {
        expect(isPublicVenueEligible({ ...base, price, priceUnit })).toBe(true);
      }
    }
  });

  it("does not memoize: the same object becomes ineligible when a fact changes", () => {
    const state: PublicVenueVisibilityState = {
      status: "published",
      listingType: "Venue",
      verified: true,
      ownerUid: "host-123",
      deletedAt: null,
    };
    expect(isPublicVenueEligible(state)).toBe(true);
    state.verified = false;
    expect(isPublicVenueEligible(state)).toBe(false);
    state.verified = true;
    state.status = "rejected";
    expect(isPublicVenueEligible(state)).toBe(false);
    state.status = "published";
    state.deletedAt = new Date();
    expect(isPublicVenueEligible(state)).toBe(false);
  });

  it("does not treat an ownerless legacy row as public inventory", () => {
    expect(isPublicVenueEligible({
      status: "published",
      listingType: "Venue",
      verified: true,
      ownerUid: null,
      deletedAt: null,
    })).toBe(false);
    expect(isLegacyClaimPageVenue({
      status: "published",
      listingType: "Venue",
      ownerUid: null,
      deletedAt: null,
    })).toBe(true);
  });

  it("treats a non-null owner UID alone as insufficient", () => {
    expect(isPublicVenueEligible({
      status: "published",
      listingType: "Venue",
      verified: false,
      ownerUid: "host-123",
      deletedAt: null,
    })).toBe(false);
  });
});

describe("public price policy", () => {
  it("requires a positive amount and a supported unit together", () => {
    expect(hasKnownPublicPrice({ price: "25000.00", priceUnit: "per_event" })).toBe(true);
    expect(hasKnownPublicPrice({ price: 25000, priceUnit: "day" })).toBe(true);
    expect(hasKnownPublicPrice({ price: " 500 ", priceUnit: " NIGHT " })).toBe(true);
    expect(hasKnownPublicPrice({ price: null, priceUnit: "day" })).toBe(false);
    expect(hasKnownPublicPrice({ price: "0", priceUnit: "day" })).toBe(false);
    expect(hasKnownPublicPrice({ price: "-1", priceUnit: "day" })).toBe(false);
    expect(hasKnownPublicPrice({ price: "abc", priceUnit: "day" })).toBe(false);
    expect(hasKnownPublicPrice({ price: "25000", priceUnit: null })).toBe(false);
    expect(hasKnownPublicPrice({ price: "25000", priceUnit: "month" })).toBe(false);
    expect(hasKnownPublicPrice({ price: "25000" })).toBe(false);
  });

  it("is not part of public eligibility", () => {
    const quoteLed = {
      status: "published" as const,
      listingType: "Venue" as const,
      verified: true,
      ownerUid: "host-123",
      deletedAt: null,
      price: null,
      priceUnit: null,
    };
    expect(isPublicVenueEligible(quoteLed)).toBe(true);
    expect(hasKnownPublicPrice(quoteLed)).toBe(false);
  });
});

describe("public detail gate", () => {
  const base = { status: "published" as const, listingType: "Stay" as const, isClaimed: true };

  it("accepts a claimed, verified listing with no price", () => {
    expect(isVerifiedHostOwnedPublicDetail({ ...base, verified: true, price: null, priceUnit: null })).toBe(true);
  });

  it("rejects an unclaimed, unverified, deleted-state or non-Venue row", () => {
    expect(isVerifiedHostOwnedPublicDetail({ ...base, isClaimed: false, verified: true })).toBe(false);
    expect(isVerifiedHostOwnedPublicDetail({ ...base, verified: false })).toBe(false);
    expect(isVerifiedHostOwnedPublicDetail({ ...base, verified: undefined })).toBe(false);
    expect(isVerifiedHostOwnedPublicDetail({ ...base, status: "pending", verified: true })).toBe(false);
    expect(isVerifiedHostOwnedPublicDetail({ ...base, status: "suspended", verified: true })).toBe(false);
    expect(isVerifiedHostOwnedPublicDetail({ ...base, listingType: "Other", verified: true })).toBe(false);
    expect(isVerifiedHostOwnedPublicDetail({ ...base, isClaimed: "yes", verified: true })).toBe(false);
  });

  it("identifies an ownerless claim-only page", () => {
    expect(isLegacyClaimOnlyPublicDetail({ status: "unclaimed", listingType: "Venue", isClaimed: false })).toBe(true);
    expect(isLegacyClaimOnlyPublicDetail({ status: "published", listingType: "Venue", isClaimed: false })).toBe(true);
    expect(isLegacyClaimOnlyPublicDetail({ status: "draft", listingType: "Venue", isClaimed: false })).toBe(false);
    expect(isLegacyClaimOnlyPublicDetail({ status: "published", listingType: "Other", isClaimed: false })).toBe(false);
    expect(isLegacyClaimOnlyPublicDetail({ status: "published", listingType: "Venue", isClaimed: true })).toBe(false);
  });
});
