// db/repo/publicProjection.test.ts — the public directory may not ship PII.
//
// app/venues/page.tsx passes the rows selected by PUBLIC_DIRECTORY_COLUMNS to a
// client component, so every key here is serialised into the HTML/RSC payload
// of an anonymous request. That is not a style preference: the page previously
// selected whole rows, and a live response contained owner_email, owner_phone,
// host_upi_id and owner_uid for 100 hosts — the exact disclosure the public API
// routes (app/api/venues, app/api/venues/[id]) project away from.
//
// Two guards: the projection must stay exactly the set the UI renders (so a
// new column is a deliberate, reviewed act), and it must never name a
// host-identifying, payment or SEO column. Hermetic: importing the repository
// does not open a pool (db/pool.ts creates it on first use).

import { describe, expect, it } from "vitest";
import { PUBLIC_DIRECTORY_COLUMNS } from "./venues";

/** Columns a venue card or the client filter engine actually reads. */
const EXPECTED_COLUMNS = [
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
  "verified",
];

/** Anything that identifies a host, moves money, or is search-engine metadata. */
const FORBIDDEN = /owner|host|upi|phone|email|kyc|seo|rule|pincode|address|deleted/i;

describe("public directory projection", () => {
  it("selects exactly the columns the directory UI renders", () => {
    expect(Object.keys(PUBLIC_DIRECTORY_COLUMNS).sort()).toEqual(EXPECTED_COLUMNS);
  });

  it("never selects a host-identifying, payment or SEO column", () => {
    const leaked = Object.keys(PUBLIC_DIRECTORY_COLUMNS).filter((key) => FORBIDDEN.test(key));
    expect(leaked).toEqual([]);
  });
});
