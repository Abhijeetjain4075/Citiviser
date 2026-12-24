import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  getLeadById: vi.fn(),
  getVenueById: vi.fn(),
  checkRateLimit: vi.fn(),
  getClientIP: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireAuth: mocks.requireAuth }));
vi.mock("@/db/repo/bookings", () => ({ getLeadById: mocks.getLeadById }));
vi.mock("@/db/repo/venues", () => ({ getVenueById: mocks.getVenueById }));
vi.mock("@/lib/rateLimit", () => ({
  checkRateLimit: mocks.checkRateLimit,
  getClientIP: mocks.getClientIP,
}));

import { GET } from "./route";

const caller = { uid: "host-123", email: "host@example.test" };
const lead = {
  id: "lead-123",
  venueId: "venue-123",
  guestUid: "guest-123",
  guestName: "Guest Example",
  guestEmail: "guest@example.test",
  guestPhone: "9876543210",
  eventDate: "2099-06-15",
  dateMode: "event",
  stayCheckIn: null,
  stayCheckOut: null,
  stayNights: null,
  quoteUnit: null,
  quoteNights: null,
  quoteNightlyRate: null,
  quoteFees: null,
  quoteTaxesIncluded: false,
  quoteTaxesNote: null,
  guestCount: 100,
  eventType: "Wedding",
  message: "Need DJ and catering.",
  status: "new",
  deletedAt: null,
  expiresAt: new Date("2099-06-16T00:00:00.000Z"),
  ownerUid: "host-123",
  internalNote: "must not be returned",
};
const venue = {
  id: "venue-123",
  propertyName: "Garden Banquet",
  city: "Noida",
  status: "published",
  listingType: "Venue",
  priceUnit: "per_event",
  ownerUid: "host-123",
  ownerPhone: "9876543210",
  ownerEmail: "host@example.test",
  hostUpiId: "host@upi",
  internalAdminNotes: "private",
};

function request(leadId = "lead-123") {
  return new NextRequest(`https://citiviser.test/api/host/quote-context?leadId=${encodeURIComponent(leadId)}`);
}

describe("GET /api/host/quote-context", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuth.mockResolvedValue(caller);
    mocks.getLeadById.mockResolvedValue(lead);
    mocks.getVenueById.mockResolvedValue(venue);
    mocks.checkRateLimit.mockResolvedValue({ allowed: true, remaining: 100, resetAt: Date.now() + 60_000, backendUnavailable: false });
    mocks.getClientIP.mockReturnValue("203.0.113.12");
  });

  it("requires an authenticated caller before reading a lead", async () => {
    mocks.requireAuth.mockRejectedValue(new Error("unauthorized"));

    const response = await GET(request());

    expect(response.status).toBe(401);
    expect(mocks.getLeadById).not.toHaveBeenCalled();
  });

  it("rejects malformed or overlong lead IDs before database reads", async () => {
    expect((await GET(request(""))).status).toBe(400);
    expect((await GET(request("x".repeat(121)))).status).toBe(400);
    expect(mocks.getLeadById).not.toHaveBeenCalled();
  });

  it("fails closed when the rate-limit backend is unavailable", async () => {
    mocks.checkRateLimit.mockResolvedValueOnce({
      allowed: false, remaining: 0, resetAt: Date.now() + 60_000, backendUnavailable: true,
    });

    const response = await GET(request());

    expect(response.status).toBe(503);
    expect(mocks.getLeadById).not.toHaveBeenCalled();
  });

  it("returns inquiry details only to the owner of a published venue", async () => {
    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(body.lead).toEqual({
      id: lead.id,
      venueId: lead.venueId,
      guestName: lead.guestName,
      guestEmail: lead.guestEmail,
      guestPhone: lead.guestPhone,
      eventDate: lead.eventDate,
      guestCount: lead.guestCount,
      eventType: lead.eventType,
      message: lead.message,
      status: lead.status,
      expiresAt: lead.expiresAt.toISOString(),
      hostQuote: undefined,
      hostQuoteAmount: undefined,
      timeSlot: undefined,
      dateMode: lead.dateMode,
      stayCheckIn: null,
      stayCheckOut: null,
      stayNights: null,
      quoteUnit: null,
      quoteNights: null,
      quoteNightlyRate: null,
      quoteFees: null,
      quoteTaxesIncluded: false,
      quoteTaxesNote: null,
    });
    expect(body.lead).not.toHaveProperty("guestUid");
    expect(body.lead).not.toHaveProperty("internalNote");
    expect(body.venue).toEqual({
      id: venue.id,
      propertyName: venue.propertyName,
      city: venue.city,
      listingType: venue.listingType ?? null,
      priceUnit: venue.priceUnit ?? null,
      status: venue.status,
    });
    expect(body.venue).not.toHaveProperty("hostUpiId");
    expect(body.venue).not.toHaveProperty("ownerPhone");
    expect(body.venue).not.toHaveProperty("internalAdminNotes");
  });

  it("does not disclose inquiry contents for an ownerless listing", async () => {
    mocks.getVenueById.mockResolvedValue({ ...venue, ownerUid: null });

    const response = await GET(request());

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Inquiry not found." });
  });

  it("does not disclose inquiry contents to another host", async () => {
    mocks.getVenueById.mockResolvedValue({ ...venue, ownerUid: "different-host" });

    expect((await GET(request()).then((res) => res.status))).toBe(404);
  });

  it("does not disclose inquiry contents for unpublished listings", async () => {
    mocks.getVenueById.mockResolvedValue({ ...venue, status: "pending" });

    expect((await GET(request()).then((res) => res.status))).toBe(404);
  });

  it("distinguishes a rate limit (429) from a rate-limit outage (503)", async () => {
    mocks.checkRateLimit.mockResolvedValueOnce({
      allowed: false, remaining: 0, resetAt: Date.now() + 60_000, backendUnavailable: false,
    });

    expect((await GET(request())).status).toBe(429);
    expect(mocks.getLeadById).not.toHaveBeenCalled();
  });
});
