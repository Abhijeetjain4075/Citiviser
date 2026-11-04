import {
  ACTIVE_EVENT_BOOKING_STATUSES,
  CITIVISER_MCP_RESOURCE_URI,
  hasOAuthClientIdClaim,
  isCanonicalAuthProfile,
  isFutureOrTodayInKolkata,
  isValidDateOnly,
  isWithinMaxPriceINR,
  matchesGuestCapacity,
  MCP_PUBLIC_LISTING_TYPES,
  type OwnInquiryRow,
  sha256Hex,
  supportsMcpAvailability,
  toMcpInquiries,
  toPublicVenue,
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
  assertFalse(hasOAuthClientIdClaim({ client_id: 123 }));
  assertFalse(hasOAuthClientIdClaim({ client_id: "x".repeat(256) }));
});

Deno.test("MCP inquiry projection returns only the fixed caller-safe field allowlist", () => {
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
    // Deliberately include fields a broad Postgres SELECT could return.
    owner_uid: "host-private-uid",
    guest_uid: "caller-uid",
    guest_name: "Private Guest Name",
    guest_email: "guest@example.com",
    guest_phone: "+919999999999",
    message: "Private inquiry message",
    host_quote: "Private quote terms",
    read_by_host: true,
    metadata: { secret: "must not escape" },
  } as unknown as OwnInquiryRow;

  const result = toMcpInquiries([row]);
  assertEquals(result.inquiries.length, 1);
  const inquiry = result.inquiries[0];
  assert(inquiry);
  assertEquals(inquiry, {
    id: "lead-123",
    venueId: "venue-456",
    eventDate: "2027-04-12",
    guestCount: 120,
    eventType: "Wedding",
    status: "quoted",
    quoteAmountINR: 250000,
    expiresAt: "2027-04-01T10:00:00.000Z",
    createdAt: "2026-11-03T10:00:00.000Z",
  });
  assertEquals(
    Object.keys(inquiry).sort(),
    [
      "createdAt",
      "eventDate",
      "eventType",
      "expiresAt",
      "guestCount",
      "id",
      "quoteAmountINR",
      "status",
      "venueId",
    ].sort(),
  );
  assertFalse("guestEmail" in inquiry);
  assertFalse("guestPhone" in inquiry);
  assertFalse("message" in inquiry);
  assertFalse("ownerUid" in inquiry);
  assertFalse("guestUid" in inquiry);
});

Deno.test("MCP resource audience URI is the exact deployed protected resource", () => {
  assertEquals(
    CITIVISER_MCP_RESOURCE_URI,
    "https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp",
  );
});

Deno.test("canonical profile resolution requires one globally unique active Auth UID mapping", () => {
  const authUid = "20000000-0000-4000-8000-000000000001";
  const matching = {
    id: authUid,
    supabase_uid: authUid,
    deleted_at: null,
  };
  assert(isCanonicalAuthProfile([matching], authUid));

  // No mapping, more than one mapping, or a duplicate UID attached to a
  // different legacy profile must all fail closed.
  assertFalse(isCanonicalAuthProfile([], authUid));
  assertFalse(isCanonicalAuthProfile(null, authUid));
  assertFalse(isCanonicalAuthProfile(undefined, authUid));
  assertFalse(isCanonicalAuthProfile([matching, {
    id: "legacy-firebase-uid",
    supabase_uid: authUid,
  }], authUid));
  assertFalse(isCanonicalAuthProfile([{
    id: "legacy-firebase-uid",
    supabase_uid: authUid,
  }], authUid));
  assertFalse(isCanonicalAuthProfile([{
    id: authUid,
    supabase_uid: "another-auth-uid",
  }], authUid));
  assertFalse(isCanonicalAuthProfile([{
    id: authUid,
    supabase_uid: null,
  }], authUid));
  assertFalse(isCanonicalAuthProfile([matching], ""));
  assertFalse(isCanonicalAuthProfile([{
    id: authUid,
    supabase_uid: authUid,
    deleted_at: "2026-11-01T00:00:00Z",
  }], authUid));
});

Deno.test("MCP listing details support both event venues and stays", () => {
  assertEquals(MCP_PUBLIC_LISTING_TYPES, ["Venue", "Stay"]);
});

Deno.test("MCP only advertises event-date availability for event venues", () => {
  assert(supportsMcpAvailability("Venue"));
  assertFalse(supportsMcpAvailability("Stay"));
  assertFalse(supportsMcpAvailability("Unknown"));
  assertFalse(supportsMcpAvailability(null));
});


Deno.test("MCP rate-limit identifiers are SHA-256 digests, not raw identities", async () => {
  const digest = await sha256Hex("citiviser-mcp");
  assertEquals(
    digest,
    "5ac7b0127ea936784852d5c4ac91f0234c7d98f42e95e9c10dc5375b338cfdf0",
  );
  assertEquals(digest.length, 64);
  assertEquals(await sha256Hex("citiviser-mcp"), digest);
  assertFalse(digest.includes("citiviser-mcp"));
  assertFalse(digest === await sha256Hex("citiviser-other"));
});
