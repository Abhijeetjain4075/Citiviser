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

const actor = { uid: "host-123", email: "host@example.test", isHost: true, isAdmin: false };
const lead = {
  id: "lead_abc123",
  venueId: "venue_abc123",
  ownerUid: actor.uid,
  guestUid: "guest-456",
  deletedAt: null,
  status: "new",
  expiresAt: null,
  createdAt: new Date("2026-10-30T08:00:00.000Z"),
  eventDate: "2026-12-20",
  checkoutDate: null,
  timeSlot: "TBD",
  guestCount: 100,
  eventType: "Wedding",
  message: "Please share a quote.",
};
const venue = {
  id: "venue_abc123",
  propertyName: "Garden Banquet",
  slug: "garden-banquet",
  listingType: "Venue",
  city: "New Delhi",
  coverImage: "https://res.cloudinary.com/demo/image/upload/v1/venue.jpg",
  ownerUid: actor.uid,
  status: "published",
  verified: true,
  deletedAt: null,
};

function request(query = "leadId=lead_abc123") {
  return new NextRequest(`https://citiviser.test/api/host/quote-context?${query}`);
}

function setupDb(leadRows: unknown[] = [lead], venueRows: unknown[] = [venue]) {
  const leadChain = {
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue(leadRows),
  };
  const venueChain = {
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue(venueRows),
  };
  const select = vi.fn()
    .mockReturnValueOnce(leadChain)
    .mockReturnValueOnce(venueChain);
  mocks.getDb.mockReturnValue({ select });
  return { select, leadChain, venueChain };
}

describe("GET /api/host/quote-context", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuth.mockResolvedValue(actor);
    mocks.checkRateLimit.mockResolvedValue({ allowed: true, resetAt: Date.now() + 60_000 });
    setupDb();
  });

  it("rejects authenticated customers before reading host inquiry data", async () => {
    mocks.requireAuth.mockResolvedValue({
      uid: "customer-456",
      email: "customer@example.test",
      isHost: false,
      isAdmin: false,
    });

    const response = await GET(request());

    expect(response.status).toBe(403);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated callers before reading the database", async () => {
    mocks.requireAuth.mockRejectedValue(new Error("unauthorized"));

    const response = await GET(request());

    expect(response.status).toBe(401);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("requires a bounded lead ID before database work", async () => {
    const response = await GET(request("leadId=" + "x".repeat(121)));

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

  it("returns 404 when the lead is not owned by the authenticated host", async () => {
    const { select } = setupDb([]);

    const response = await GET(request());

    expect(response.status).toBe(404);
    expect(select).toHaveBeenCalledTimes(1);
  });

  it("returns 404 when the venue is not owned by the authenticated host", async () => {
    const { select } = setupDb([lead], []);

    const response = await GET(request());

    expect(response.status).toBe(404);
    expect(select).toHaveBeenCalledTimes(2);
  });

  it("returns only the minimal host quote workspace projection", async () => {
    const { leadChain, venueChain } = setupDb();

    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(leadChain.where).toHaveBeenCalledTimes(1);
    expect(venueChain.where).toHaveBeenCalledTimes(1);
    expect(body).toMatchObject({
      lead: {
        id: lead.id,
        status: "new",
        eventDate: lead.eventDate,
        guestCount: lead.guestCount,
      },
      venue: {
        id: venue.id,
        propertyName: venue.propertyName,
        listingType: "Venue",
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
      "hostUpiId",
      "guestIdDocumentUrl",
    ]) {
      expect(serialized).not.toContain(privateField);
    }
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("returns 410 for a legacy lead without a verified guest identity", async () => {
    setupDb([{ ...lead, guestUid: null }]);

    const response = await GET(request());

    expect(response.status).toBe(410);
  });
});
