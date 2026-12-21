// db/repo/publicProjection.test.ts — public surfaces may not ship PII.
//
// listPublicVenues returns rows that are serialised into the HTML/RSC payload
// of an anonymous request. Every key is a deliberate, reviewed act. The SQL
// predicate is also checked here so it cannot drift from
// lib/venueVisibility.isPublicVenueEligible.

import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import {
  PUBLIC_VENUE_COLUMNS,
  PUBLIC_VENUE_DETAIL_COLUMNS,
  publicVenueConditions,
} from "./venues";


const EXPECTED_PUBLIC_COLUMNS = [
  "amenities",
  "cancellationPolicy",
  "city",
  "coverImage",
  "createdAt",
  "featured",
  "id",
  "images",
  "listingType",
  "maxGuestCapacity",
  "minGuestCapacity",
  "price",
  "priceUnit",
  "propertyName",
  "propertyType",
  "shortDesc",
  "slug",
  "state",
  "status",
  "updatedAt",
  "verified",
];

const FORBIDDEN = /owner|host|upi|phone|email|kyc|address|pincode|deleted/i;

describe("public venue projection", () => {
  it("selects exactly the guest-safe columns the directory renders", () => {
    expect(Object.keys(PUBLIC_VENUE_COLUMNS).sort()).toEqual(EXPECTED_PUBLIC_COLUMNS);
  });

  it("never selects a host-identifying, payment or address column", () => {
    expect(Object.keys(PUBLIC_VENUE_COLUMNS).filter((key) => FORBIDDEN.test(key))).toEqual([]);
  });

  it("detail adds only public copy and a derived claim marker", () => {
    const keys = Object.keys(PUBLIC_VENUE_DETAIL_COLUMNS).sort();
    expect(keys).toEqual([
      ...EXPECTED_PUBLIC_COLUMNS,
      "country",
      "description",
      "isClaimed",
      "seoDescription",
      "seoKeywords",
      "seoTitle",
    ].sort());
    expect(keys.filter((key) => FORBIDDEN.test(key))).toEqual([]);
  });
});

describe("canonical SQL predicate", () => {
  it("requires exactly the public facts and no price condition", () => {
    const compiled = new PgDialect().sqlToQuery(
      sql.join(publicVenueConditions(), sql` AND `),
    );
    for (const column of [
      "status",
      "verified",
      "deleted_at",
      "owner_uid",
      "listing_type",
    ]) {
      expect(compiled.sql).toContain(column);
    }
    expect(compiled.sql).toContain("'Venue', 'Stay'");
    // Quote-led inventory: a missing or unknown price must not remove a listing
    // from general discovery. Price applies only to price filters and sorting.
    expect(compiled.sql).not.toContain("price");
    expect(publicVenueConditions()).toHaveLength(5);
  });
});
