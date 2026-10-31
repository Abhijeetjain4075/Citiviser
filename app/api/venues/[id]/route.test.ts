import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  getDb: vi.fn(),
  checkRateLimit: vi.fn(),
  getClientIP: vi.fn(),
}));

vi.mock("@/db/client", () => ({ getDb: mocks.getDb }));
vi.mock("@/lib/rateLimit", () => ({
  checkRateLimit: mocks.checkRateLimit,
  getClientIP: mocks.getClientIP,
}));

import { GET } from "./route";

const request = new NextRequest("https://citiviser.test/api/venues/venue_123");
const venueRow = {
  id: "venue_123",
  slug: "garden-banquet",
  propertyName: "Garden Banquet",
  propertyType: "Banquet Hall",
  listingType: "Venue",
  city: "New Delhi",
  state: "Delhi",
  price: "80000.00",
  priceUnit: "per_event",
  minGuestCapacity: 50,
  maxGuestCapacity: 300,
  coverImage: null,
  images: [],
  amenities: [],
  description: "Host-submitted copy.",
  status: "published",
  verified: false,
  ownerUid: null,
  deletedAt: null,
};

function setup(rows: unknown[] = [venueRow]) {
  const query = {
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue(rows),
  };
  mocks.getDb.mockReturnValue({ select: vi.fn(() => query) });
  return query;
}

describe("GET /api/venues/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkRateLimit.mockResolvedValue({ allowed: true, resetAt: Date.now() + 60_000 });
    mocks.getClientIP.mockReturnValue("203.0.113.42");
    setup();
  });

  it("fails closed before DB reads when the limiter is unavailable", async () => {
    mocks.checkRateLimit.mockResolvedValue({
      allowed: false,
      backendUnavailable: true,
      resetAt: Date.now() + 60_000,
    });

    const response = await GET(request, { params: Promise.resolve({ id: "venue_123" }) });

    expect(response.status).toBe(503);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("rejects an overlong ID before DB access", async () => {
    const response = await GET(request, { params: Promise.resolve({ id: "x".repeat(121) }) });

    expect(response.status).toBe(400);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("uses a separate bounded detail-read budget", async () => {
    await GET(request, { params: Promise.resolve({ id: "venue_123" }) });

    expect(mocks.checkRateLimit).toHaveBeenCalledWith(expect.objectContaining({
      key: "public-venues:detail:203.0.113.42",
      max: 120,
      windowMs: 60_000,
      failClosed: true,
    }));
  });

  it("does not expose internal owner IDs when calculating claimability", async () => {
    setup([venueRow]);

    const response = await GET(request, { params: Promise.resolve({ id: "venue_123" }) });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.venue.claimable).toBe(true);
    expect(body.venue.ownerUid).toBeUndefined();
    expect(body.venue.deletedAt).toBeUndefined();
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("does not expose a published but unverified owner-linked listing", async () => {
    setup([{
      ...venueRow,
      ownerUid: "host-123",
      verified: false,
    }]);

    const response = await GET(request, { params: Promise.resolve({ id: "venue_123" }) });

    expect(response.status).toBe(404);
  });

  it("returns 404 when no public or claimable listing exists", async () => {
    setup([]);

    const response = await GET(request, { params: Promise.resolve({ id: "missing" }) });

    expect(response.status).toBe(404);
  });
});
