import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  checkRateLimit: vi.fn(),
  getDb: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireAuth: mocks.requireAuth }));
vi.mock("@/db/repo/rateLimit", () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock("@/db/client", () => ({ getDb: mocks.getDb }));

import { GET } from "./route";

const actor = { uid: "guest-123", email: "guest@example.test" };
const baseContext = {
  lead: {
    id: "lead_abc123",
    venueId: "venue_abc123",
    ownerUid: "host-456",
    guestUid: actor.uid,
    status: "quoted",
    hostQuoteAmount: "25000.00",
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    eventDate: "2026-12-20",
    checkoutDate: null,
    timeSlot: "TBD",
    guestCount: 100,
    eventType: "Wedding",
    message: "Please share availability.",
  },
  venue: {
    id: "venue_abc123",
    slug: "garden-banquet",
    propertyName: "Garden Banquet",
    city: "New Delhi",
    price: "50000.00",
    priceUnit: "per_event",
    hostUpiId: "host@upi",
    ownerUid: "host-456",
    status: "published",
    verified: true,
    deletedAt: null,
    listingType: "Venue",
    ownerName: "Host Name",
    coverImage: "https://res.cloudinary.com/demo/image/upload/v1/venue.jpg",
  },
};

function request(query = "venueId=venue_abc123&leadId=lead_abc123") {
  return new NextRequest(`https://citiviser.test/api/booking-context?${query}`);
}

function setup(rows: unknown[] = [baseContext]) {
  const queryChain = {
    from: vi.fn().mockReturnThis(),
    innerJoin: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue(rows),
  };
  const select = vi.fn(() => queryChain);
  mocks.getDb.mockReturnValue({ select });
  return { select, queryChain };
}

describe("GET /api/booking-context", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuth.mockResolvedValue(actor);
    mocks.checkRateLimit.mockResolvedValue({ allowed: true, resetAt: Date.now() + 60_000 });
    setup();
  });

  it("requires an authenticated guest before database access", async () => {
    mocks.requireAuth.mockRejectedValue(new Error("unauthorized"));

    const response = await GET(request());

    expect(response.status).toBe(401);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("validates both resource identifiers before database access", async () => {
    const response = await GET(request("venueId=venue_abc123"));

    expect(response.status).toBe(400);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("fails closed when the rate-limit backend is unavailable", async () => {
    mocks.checkRateLimit.mockResolvedValue({
      allowed: false,
      backendUnavailable: true,
      resetAt: Date.now() + 60_000,
    });

    const response = await GET(request());

    expect(response.status).toBe(503);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("returns 404 for a missing record or a lead not owned by the caller", async () => {
    setup([]);

    const response = await GET(request());

    expect(response.status).toBe(404);
    expect(mocks.getDb).toHaveBeenCalledTimes(1);
  });

  it("uses a minimal authenticated join and returns only the checkout projection", async () => {
    const { select, queryChain } = setup();

    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(select).toHaveBeenCalledTimes(1);
    expect(queryChain.innerJoin).toHaveBeenCalledTimes(1);
    expect(queryChain.where).toHaveBeenCalledTimes(1);
    expect(queryChain.limit).toHaveBeenCalledWith(1);
    expect(body).toMatchObject({
      venue: {
        id: baseContext.venue.id,
        hostUpiId: "host@upi",
        listingType: "Venue",
      },
      lead: {
        id: baseContext.lead.id,
        status: "quoted",
        hostQuoteAmount: "25000.00",
      },
    });
    const serialized = JSON.stringify(body);
    for (const privateField of [
      "guestUid",
      "ownerUid",
      "guestName",
      "guestEmail",
      "guestPhone",
      "ownerEmail",
      "ownerPhone",
      "hostPhone",
      "guestIdDocumentUrl",
    ]) {
      expect(serialized).not.toContain(privateField);
    }
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("vary")).toContain("Cookie");
  });

  it("rejects a quote whose ownership has changed between the lead and venue", async () => {
    setup([{
      ...baseContext,
      venue: { ...baseContext.venue, ownerUid: "new-host-789" },
    }]);

    const response = await GET(request());

    expect(response.status).toBe(409);
  });

  it("rejects leads that are not in the quoted payment state", async () => {
    setup([{
      ...baseContext,
      lead: { ...baseContext.lead, status: "new" },
    }]);

    const response = await GET(request());

    expect(response.status).toBe(409);
  });

  it("rejects expired quotes", async () => {
    setup([{
      ...baseContext,
      lead: { ...baseContext.lead, expiresAt: new Date(Date.now() - 60_000) },
    }]);

    const response = await GET(request());

    expect(response.status).toBe(410);
  });

  it("rejects published listings with no host payout destination", async () => {
    setup([{
      ...baseContext,
      venue: { ...baseContext.venue, hostUpiId: null },
    }]);

    const response = await GET(request());

    expect(response.status).toBe(409);
  });
});
