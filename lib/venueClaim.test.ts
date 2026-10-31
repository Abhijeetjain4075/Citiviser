import { describe, expect, it } from "vitest";
import { isVenueClaimable } from "@/lib/venueClaim";

describe("isVenueClaimable", () => {
  it.each(["unclaimed", "published"])("allows ownerless, non-deleted %s rows into moderation", (status) => {
    expect(isVenueClaimable({ status, ownerUid: null, deletedAt: null })).toBe(true);
  });

  it.each(["draft", "pending", "rejected", "inactive", "deleted"])("rejects ownerless %s rows", (status) => {
    expect(isVenueClaimable({ status, ownerUid: null, deletedAt: null })).toBe(false);
  });

  it("rejects published venues with an owner", () => {
    expect(isVenueClaimable({ status: "published", ownerUid: "auth-user-id", deletedAt: null })).toBe(false);
  });

  it("rejects unclaimed rows that already have an owner", () => {
    expect(isVenueClaimable({ status: "unclaimed", ownerUid: "auth-user-id", deletedAt: null })).toBe(false);
  });

  it("rejects soft-deleted rows", () => {
    expect(isVenueClaimable({ status: "published", ownerUid: null, deletedAt: new Date() })).toBe(false);
  });

  it("fails closed when ownership/deletion state was not selected", () => {
    expect(isVenueClaimable({ status: "published" })).toBe(false);
    expect(isVenueClaimable({ status: "unclaimed", ownerUid: null })).toBe(false);
  });
});
