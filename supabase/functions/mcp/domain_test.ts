import {
  ACTIVE_EVENT_BOOKING_STATUSES,
  hasExactMcpResourceAudience,
  hasOAuthClientIdClaim,
  isAllowedOAuthClientId,
  isCanonicalAuthProfile,
  isFutureOrTodayInKolkata,
  isPublicVenueRowEligible,
  isValidDateOnly,
  isVerifiedHostOwnerProfile,
  isVerifiedHostProfile,
  isWithinMaxPriceINR,
  matchesGuestCapacity,
  type OwnInquiryRow,
  parseMcpAmount,
  parseOAuthClientIdAllowlist,
  type PublicVenueRow,
  resolveSupabaseMcpEndpoints,
  safeMcpText,
  sha256Hex,
  toMcpInquiries,
  toPublicVenue,
  toPublicVenueSearchResult,
} from "./domain.ts";
import { assert, assertEquals, assertFalse } from "@std/assert";

Deno.test("date-only validation rejects impossible calendar dates", () => {
  assert(isValidDateOnly("2028-02-29"));
  assertFalse(isValidDateOnly("2027-02-29"));
  assertFalse(isValidDateOnly("2026-13-01"));
  assertFalse(isValidDateOnly("2026-04-31"));
  assertFalse(isValidDateOnly("2026-01-01T00:00:00Z"));
});

Deno.test("India local date boundary is applied using Asia/Kolkata", () => {
  const beforeIndiaMidnight = new Date("2026-11-02T18:29:59.000Z");
  const atIndiaMidnight = new Date("2026-11-02T18:30:00.000Z");
  assertEquals(
    isFutureOrTodayInKolkata("2026-11-02", beforeIndiaMidnight),
    true,
  );
  assertEquals(
    isFutureOrTodayInKolkata("2026-11-03", beforeIndiaMidnight),
    true,
  );
  assertEquals(isFutureOrTodayInKolkata("2026-11-02", atIndiaMidnight), false);
  assertEquals(isFutureOrTodayInKolkata("2026-11-03", atIndiaMidnight), true);
});

Deno.test("guest capacity filter honours inclusive minimum and maximum", () => {
  const venue = { min_guest_capacity: 50, max_guest_capacity: 200 };
  assert(matchesGuestCapacity(venue, 50));
  assert(matchesGuestCapacity(venue, 200));
  assertFalse(matchesGuestCapacity(venue, 49));
  assertFalse(matchesGuestCapacity(venue, 201));
});

Deno.test("public projection never returns host contact, UPI, or ownership fields", () => {
  const publicVenue = toPublicVenue({
    id: "venue-1",
    slug: "sample-venue",
    property_name: "Sample Venue",
    property_type: "Banquet Hall",
    listing_type: "Venue",
    city: "Delhi",
    state: "Delhi",
    price: "25000.00",
    price_unit: "per_event",
    min_guest_capacity: 50,
    max_guest_capacity: 200,
    cover_image: "https://res.cloudinary.com/example/image/upload/venue.jpg",
    images: [
      "https://res.cloudinary.com/example/image/upload/venue.jpg",
      "http://insecure.example/image.jpg",
      "javascript:alert(1)",
    ],
    amenities: ["Parking", "WiFi"],
    description: "A sample venue",
    short_desc: "Sample",
    cancellation_policy: "Moderate",
    owner_uid: null,
  });
  assertEquals(publicVenue.name, "Sample Venue");
  assertEquals(publicVenue.priceINR, 25000);
  assertEquals(publicVenue.images.length, 1);
  assertEquals(
    publicVenue.url,
    "https://citiviser.vercel.app/venues/sample-venue",
  );
  assertFalse("ownerUid" in publicVenue);
  assertFalse("ownerPhone" in publicVenue);
  assertFalse("hostUpiId" in publicVenue);
});

Deno.test("active booking states match the database uniqueness contract", () => {
  assertEquals(
    ACTIVE_EVENT_BOOKING_STATUSES,
    ["slot_locked", "utr_submitted", "confirmed"],
  );
  assertFalse(
    (ACTIVE_EVENT_BOOKING_STATUSES as readonly string[]).includes("completed"),
  );
  assertFalse(
    (ACTIVE_EVENT_BOOKING_STATUSES as readonly string[]).includes("cancelled"),
  );
  assertFalse(
    (ACTIVE_EVENT_BOOKING_STATUSES as readonly string[]).includes("refunded"),
  );
});

Deno.test("maximum price filtering compares numeric INR values, not text ordering", () => {
  assert(isWithinMaxPriceINR("10000.00", 15000));
  assert(isWithinMaxPriceINR(999, 1000));
  assertFalse(isWithinMaxPriceINR("10000.00", 9000));
  assertFalse(isWithinMaxPriceINR("not-a-price", 15000));
  assertFalse(isWithinMaxPriceINR(null, 15000));
  assertFalse(isWithinMaxPriceINR("100", 0));
});

Deno.test("OAuth MCP authorization requires a bounded client_id claim", () => {
  assert(hasOAuthClientIdClaim({ client_id: "chatgpt-client-123" }));
  assertFalse(hasOAuthClientIdClaim(null));
  assertFalse(hasOAuthClientIdClaim({}));
  assertFalse(hasOAuthClientIdClaim({ client_id: "" }));
  assertFalse(hasOAuthClientIdClaim({ client_id: "   " }));
  assertFalse(hasOAuthClientIdClaim({ client_id: "x\u0000y" }));
  assertFalse(hasOAuthClientIdClaim({ client_id: 123 }));
  assertFalse(hasOAuthClientIdClaim({ client_id: "x".repeat(2049) }));
});

Deno.test("OAuth client allowlist fails closed on absent or malformed JSON", () => {
  assertEquals(parseOAuthClientIdAllowlist(undefined).size, 0);
  assertEquals(parseOAuthClientIdAllowlist("").size, 0);
  assertEquals(parseOAuthClientIdAllowlist("not-json").size, 0);
  assertEquals(parseOAuthClientIdAllowlist("[]").size, 0);
  assertEquals(parseOAuthClientIdAllowlist('["good","bad\\n"]').size, 0);
  const allowlist = parseOAuthClientIdAllowlist(
    '["chatgpt-client-123","https://chatgpt.com/client.json"]',
  );
  assertEquals(allowlist.size, 2);
  assert(
    isAllowedOAuthClientId({ client_id: "chatgpt-client-123" }, allowlist),
  );
  assertFalse(isAllowedOAuthClientId({ client_id: "other-client" }, allowlist));
  assertFalse(
    isAllowedOAuthClientId(
      { client_id: "chatgpt-client-123" },
      new Set<string>(),
    ),
  );
});

Deno.test("exact MCP resource audience rejects generic and multi-audience tokens", () => {
  const resource = "https://example.supabase.co/functions/v1/mcp";
  assert(hasExactMcpResourceAudience({ aud: resource }, resource));
  assert(hasExactMcpResourceAudience({ aud: [resource] }, resource));
  assertFalse(hasExactMcpResourceAudience({ aud: "authenticated" }, resource));
  assertFalse(
    hasExactMcpResourceAudience({ aud: [resource, resource] }, resource),
  );
  assertFalse(
    hasExactMcpResourceAudience({ aud: [resource, "authenticated"] }, resource),
  );
  assertFalse(hasExactMcpResourceAudience({}, resource));
  assertFalse(hasExactMcpResourceAudience(null, resource));
});

Deno.test("SHA-256 limiter keys use lowercase hex and a known vector", async () => {
  assertEquals(
    await sha256Hex("abc"),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
});

function priceUnitFixture(listingType: string, priceUnit: string | null) {
  return toPublicVenue({
    id: "venue-price-unit-test",
    slug: "price-unit-test",
    property_name: "Price Unit Test Listing",
    property_type: "Other",
    listing_type: listingType,
    city: "Delhi",
    state: "Delhi",
    price: "25000",
    price_unit: priceUnit,
    min_guest_capacity: null,
    max_guest_capacity: null,
    cover_image: null,
    images: null,
    amenities: null,
    description: null,
    short_desc: null,
    cancellation_policy: null,
    owner_uid: null,
  });
}

Deno.test("search projection preserves host-supplied Venue and Stay price units", () => {
  const cases = [
    ["Venue", "per_event"],
    ["Stay", "per_night"],
  ] as const;

  for (const [listingType, suppliedUnit] of cases) {
    const result = toPublicVenueSearchResult(
      priceUnitFixture(listingType, suppliedUnit),
    );
    assertEquals(result.listingType, listingType);
    assertEquals(result.priceUnit, suppliedUnit);
  }
});

Deno.test("search projection preserves missing units as null without inference", () => {
  for (const listingType of ["Venue", "Stay"]) {
    const result = toPublicVenueSearchResult(
      priceUnitFixture(listingType, null),
    );
    assertEquals(result.priceUnit, null);
  }
});

Deno.test("search projection preserves an explicit unknown host-supplied unit", () => {
  const result = toPublicVenueSearchResult(
    priceUnitFixture("Venue", "unknown"),
  );
  assertEquals(result.priceUnit, "unknown");
});

Deno.test("canonical inquiry identity requires one active exact UID crosswalk", () => {
  const authUid = "20000000-0000-4000-8000-000000000001";
  const canonical = {
    id: authUid,
    supabase_uid: authUid,
    deleted_at: null,
  };

  assert(isCanonicalAuthProfile([canonical], authUid));
  assertFalse(isCanonicalAuthProfile([], authUid));
  assertFalse(isCanonicalAuthProfile(null, authUid));
  assertFalse(isCanonicalAuthProfile(undefined, authUid));
  assertFalse(isCanonicalAuthProfile([canonical, canonical], authUid));
  assertFalse(isCanonicalAuthProfile([{
    id: "legacy-firebase-uid",
    supabase_uid: authUid,
    deleted_at: null,
  }], authUid));
  assertFalse(isCanonicalAuthProfile([{
    id: authUid,
    supabase_uid: "another-auth-uid",
    deleted_at: null,
  }], authUid));
  assertFalse(isCanonicalAuthProfile([{
    id: authUid,
    supabase_uid: authUid,
    deleted_at: "2026-11-01T00:00:00.000Z",
  }], authUid));
  assertFalse(isCanonicalAuthProfile([canonical], ""));
});

Deno.test("MCP inquiry projection exposes only the fixed guest-safe fields", () => {
  const row = {
    id: "lead-123",
    venue_id: "venue-456",
    event_date: "2027-04-12",
    guest_count: 120,
    event_type: "Wedding",
    status: "quoted",
    host_quote_amount: "250000.00",
    expires_at: "2027-04-01T10:00:00.000Z",
    created_at: "2026-11-03T10:00:00.000Z",
    owner_uid: "host-private-uid",
    guest_uid: "caller-uid",
    guest_name: "Private Guest Name",
    guest_email: "guest@example.test",
    guest_phone: "+919999999999",
    message: "Private inquiry message",
    host_quote: "Private quote terms",
    read_by_host: true,
    metadata: { secret: "must not escape" },
  } as unknown as OwnInquiryRow;

  const result = toMcpInquiries([row]);
  assertEquals(result.inquiries, [{
    id: "lead-123",
    venueId: "venue-456",
    eventDate: "2027-04-12",
    guestCount: 120,
    eventType: "Wedding",
    status: "quoted",
    quoteAmountINR: 250000,
    expiresAt: "2027-04-01T10:00:00.000Z",
    createdAt: "2026-11-03T10:00:00.000Z",
  }]);
  const inquiry = result.inquiries[0];
  assert(inquiry);
  for (
    const key of [
      "ownerUid",
      "guestUid",
      "guestEmail",
      "guestPhone",
      "message",
      "hostQuote",
      "metadata",
    ]
  ) {
    assertFalse(key in inquiry);
  }
});

Deno.test("MCP inquiry projection normalizes invalid quote and guest count safely", () => {
  const rows: OwnInquiryRow[] = [{
    id: "lead-124",
    venue_id: "venue-456",
    event_date: "2027-04-12",
    guest_count: -1,
    event_type: "Wedding\u0000",
    status: "quoted\nforged",
    host_quote_amount: "not-a-number",
    expires_at: null,
    created_at: "2026-11-03T10:00:00.000Z",
  }];

  const result = toMcpInquiries(rows);
  assertEquals(result.inquiries[0]?.guestCount, 0);
  assertEquals(result.inquiries[0]?.quoteAmountINR, null);
  assertEquals(result.inquiries[0]?.eventType, "Wedding");
  assertEquals(result.inquiries[0]?.status, "quotedforged");
});

Deno.test("verified host projection requires canonical identity and all host trust flags", () => {
  const authUid = "auth-host-123";
  const base = {
    id: authUid,
    supabase_uid: authUid,
    deleted_at: null,
    role: "host",
    is_host: true,
    email_verified: true,
  };
  assert(isVerifiedHostProfile([base], authUid));
  assertFalse(isVerifiedHostProfile([{ ...base, role: "customer" }], authUid));
  assertFalse(isVerifiedHostProfile([{ ...base, is_host: false }], authUid));
  assertFalse(
    isVerifiedHostProfile([{ ...base, email_verified: false }], authUid),
  );
  assertFalse(
    isVerifiedHostProfile(
      [{ ...base, deleted_at: "2026-12-17T00:00:00Z" }],
      authUid,
    ),
  );
  assertFalse(
    isVerifiedHostProfile([{ ...base, supabase_uid: "other" }], authUid),
  );
  assertFalse(isVerifiedHostProfile([base, base], authUid));
});

Deno.test("public listing owner gate requires a canonical active verified host profile", () => {
  const ownerUid = "auth-owner-123";
  const validOwner = {
    id: ownerUid,
    supabase_uid: ownerUid,
    deleted_at: null,
    role: "host",
    is_host: true,
    email_verified: true,
  };

  assert(isVerifiedHostOwnerProfile(validOwner, ownerUid));
  assertFalse(isVerifiedHostOwnerProfile(null, ownerUid));
  assertFalse(isVerifiedHostOwnerProfile(validOwner, "different-owner"));
  assertFalse(
    isVerifiedHostOwnerProfile(
      { ...validOwner, supabase_uid: "other" },
      ownerUid,
    ),
  );
  assertFalse(
    isVerifiedHostOwnerProfile({ ...validOwner, role: "admin" }, ownerUid),
  );
  assertFalse(
    isVerifiedHostOwnerProfile({ ...validOwner, is_host: false }, ownerUid),
  );
  assertFalse(
    isVerifiedHostOwnerProfile(
      { ...validOwner, email_verified: false },
      ownerUid,
    ),
  );
  assertFalse(
    isVerifiedHostOwnerProfile(
      { ...validOwner, deleted_at: "2026-12-18T00:00:00Z" },
      ownerUid,
    ),
  );
});

Deno.test("MCP amount parser accepts bounded INR values without locale coercion", () => {
  assertEquals(parseMcpAmount("500"), 500);
  assertEquals(parseMcpAmount("500.25"), 500.25);
  assertEquals(parseMcpAmount("10000000.00"), 10000000);
  assertEquals(parseMcpAmount(" 1250.5 "), 1250.5);
  for (
    const value of [
      "",
      "0",
      "-1",
      "1,000",
      "1e3",
      "1.001",
      "10000000.01",
      "100000000",
      "NaN",
      "Infinity",
    ]
  ) {
    assertEquals(parseMcpAmount(value), null, value);
  }
  assertEquals(parseMcpAmount(null), null);
  assertEquals(parseMcpAmount(Number.NaN), null);
});

Deno.test("MCP display text removes control and bidi override characters and bounds output", () => {
  assertEquals(safeMcpText("Host\u0000\u202EName\n", 40), "HostName");
  assertEquals(safeMcpText("x".repeat(300), 80).length, 80);
  assertEquals(safeMcpText(null), "");
});

Deno.test("MCP OAuth issuer and resource URI derive from the deployed Supabase project", () => {
  assertEquals(
    resolveSupabaseMcpEndpoints("https://staging-ref.supabase.co/"),
    {
      issuer: "https://staging-ref.supabase.co/auth/v1",
      resourceUri: "https://staging-ref.supabase.co/functions/v1/mcp",
    },
  );
});

Deno.test("MCP venue eligibility matches the website public predicate", () => {
  const base: PublicVenueRow = {
    id: "venue-1",
    slug: "venue-1",
    property_name: "Verified venue",
    property_type: "Banquet Hall",
    listing_type: "Venue",
    city: "Jaipur",
    state: "Rajasthan",
    price: "25000.00",
    price_unit: "per_event",
    min_guest_capacity: 50,
    max_guest_capacity: 500,
    cover_image: null,
    images: [],
    amenities: [],
    description: null,
    short_desc: null,
    cancellation_policy: "Moderate",
    owner_uid: "host-1",
  };

  assert(isPublicVenueRowEligible(base));
  assertFalse(isPublicVenueRowEligible({ ...base, listing_type: "Other" }));
  assertFalse(isPublicVenueRowEligible({ ...base, listing_type: null }));
  // Quote-led: an unknown price or unit stays discoverable, with null fields.
  assert(isPublicVenueRowEligible({ ...base, price: null }));
  assert(isPublicVenueRowEligible({ ...base, price_unit: null }));
  // A non-positive or missing amount is null; the stored unit is reported
  // verbatim and never inferred or rewritten.
  assertEquals(toPublicVenue({ ...base, price: "0" }).priceINR, null);
  assertEquals(toPublicVenue({ ...base, price: null }).priceINR, null);
  assertEquals(toPublicVenue({ ...base, price_unit: null }).priceUnit, null);
  assertEquals(
    toPublicVenue({ ...base, price_unit: "month" }).priceUnit,
    "month",
  );
});

Deno.test("MCP endpoint resolver permits local HTTP only for loopback development", () => {
  assertEquals(
    resolveSupabaseMcpEndpoints("http://127.0.0.1:54321"),
    {
      issuer: "http://127.0.0.1:54321/auth/v1",
      resourceUri: "http://127.0.0.1:54321/functions/v1/mcp",
    },
  );
});

Deno.test("MCP endpoint resolver fails closed on invalid, insecure, or path-bearing project URLs", () => {
  const invalidValues: Array<string | null | undefined> = [
    undefined,
    null,
    "",
    "not-a-url",
    "http://attacker.example",
    "https://attacker.example",
    "https://nested.project.supabase.co",
    "https://supabase.co",
    "https://user:pass@project.supabase.co",
    "https://project.supabase.co/other",
    "https://project.supabase.co?override=1",
    "https://project.supabase.co#fragment",
    "https://project.supabase.co:8443",
  ];

  for (const value of invalidValues) {
    let rejected = false;
    try {
      resolveSupabaseMcpEndpoints(value);
    } catch {
      rejected = true;
    }
    assert(rejected, String(value));
  }
});
