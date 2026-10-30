import { describe, expect, it } from "vitest";
import { isVenuePubliclyBookable } from "@/lib/venuePublication";

const valid = {
  status: "published",
  ownerUid: "auth-user-id",
  verified: true,
  deletedAt: null,
};

describe("isVenuePubliclyBookable", () => {
  it("allows only an active, published, owned listing with explicit host-authority review", () => {
    expect(isVenuePubliclyBookable(valid)).toBe(true);
  });

  it.each([
    { ...valid, status: "pending" },
    { ...valid, status: "inactive" },
    { ...valid, ownerUid: null },
    { ...valid, ownerUid: "   " },
    { ...valid, verified: false },
    { ...valid, verified: null },
    { ...valid, deletedAt: new Date() },
    { ...valid, deletedAt: "2026-10-30T00:00:00.000Z" },
  ])("rejects a listing that does not satisfy every publication invariant", (state) => {
    expect(isVenuePubliclyBookable(state)).toBe(false);
  });

  it("fails closed when selected fields are missing", () => {
    expect(isVenuePubliclyBookable({ status: "published", ownerUid: "host" })).toBe(false);
    expect(isVenuePubliclyBookable({ ...valid, deletedAt: undefined })).toBe(false);
  });
});
