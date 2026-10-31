import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  checkRateLimit: vi.fn(),
  getClientIP: vi.fn(),
  getDb: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ requireAuth: mocks.requireAuth }));
vi.mock("@/lib/rateLimit", () => ({ checkRateLimit: mocks.checkRateLimit, getClientIP: mocks.getClientIP }));
vi.mock("@/db/client", () => ({ getDb: mocks.getDb }));

import { GET } from "./route";

const host = { uid: "host-123", email: "host@example.test", emailVerified: true };
const venue = {
  id: "venue_legacy_123", propertyName: "Garden Banquet", propertyType: "Banquet Hall",
  listingType: "Venue", address: "Sector 62", city: "Noida", state: "Uttar Pradesh",
  status: "published", ownerUid: null, deletedAt: null,
};

function setup(venueRows: unknown[] = [venue], bookingRows: unknown[] = [], leadRows: unknown[] = []) {
  let queryIndex = 0;
  const rows = [venueRows, bookingRows, leadRows];
  const select = vi.fn(() => {
    const selected = rows[queryIndex++] ?? [];
    const query = {
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue(selected),
    };
    return query;
  });
  mocks.getDb.mockReturnValue({ select });
  return select;
}
const request = new NextRequest("https://citiviser.test/api/host/claimable-venues/venue_legacy_123");
const ctx = { params: Promise.resolve({ id: "venue_legacy_123" }) };

describe("GET /api/host/claimable-venues/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuth.mockResolvedValue(host);
    mocks.checkRateLimit.mockResolvedValue({ allowed: true, remaining: 10, resetAt: Date.now() + 60_000 });
    mocks.getClientIP.mockReturnValue("203.0.113.14");
    setup();
  });

  it("requires verified authentication", async () => {
    mocks.requireAuth.mockRejectedValue(new Error("unauthorized"));
    expect((await GET(request, ctx)).status).toBe(401);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("requires verified email before returning claim context", async () => {
    mocks.requireAuth.mockResolvedValue({ ...host, emailVerified: false });
    expect((await GET(request, ctx)).status).toBe(403);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("returns only the minimum claim-context projection", async () => {
    setup([{
      ...venue, ownerEmail: "private@example.test", ownerPhone: "+919876543210",
      hostUpiId: "host@upi", price: "45000", description: "private text",
      images: ["https://private.example/image.png"], verified: false,
    }]);
    const response = await GET(request, ctx);
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.venue).toEqual({
      id: venue.id, propertyName: venue.propertyName, category: venue.propertyType,
      listingType: venue.listingType, address: venue.address, city: venue.city, state: venue.state,
    });
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("does not reveal owned, deleted or non-claimable records", async () => {
    setup([]);
    expect((await GET(request, ctx)).status).toBe(404);
  });

  it("blocks claims with active bookings or leads pending manual review", async () => {
    setup([venue], [{ id: "booking_1" }], []);
    expect((await GET(request, ctx)).status).toBe(409);
  });

  it("returns 503 when the fail-closed rate-limit backend is unavailable", async () => {
    mocks.checkRateLimit.mockResolvedValueOnce({ allowed: false, remaining: 0, resetAt: Date.now() + 60_000, backendUnavailable: true });
    expect((await GET(request, ctx)).status).toBe(503);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("returns 429 when the authenticated account exceeds its detail budget", async () => {
    mocks.checkRateLimit.mockResolvedValueOnce({ allowed: false, remaining: 0, resetAt: Date.now() + 60_000, backendUnavailable: false });
    expect((await GET(request, ctx)).status).toBe(429);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });
});
