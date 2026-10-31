import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { sql } from "drizzle-orm";

const mocks = vi.hoisted(() => ({ requireAuth: vi.fn(), checkRateLimit: vi.fn(), getClientIP: vi.fn(), getDb: vi.fn(), notExists: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireAuth: mocks.requireAuth }));
vi.mock("@/lib/rateLimit", () => ({ checkRateLimit: mocks.checkRateLimit, getClientIP: mocks.getClientIP }));
vi.mock("@/db/client", () => ({ getDb: mocks.getDb }));
vi.mock("drizzle-orm", async (importOriginal) => { const actual = await importOriginal<typeof import("drizzle-orm")>(); return { ...actual, notExists: mocks.notExists }; });

import { GET } from "./route";

const caller = { uid: "host-123", email: "host@example.test", emailVerified: true, isHost: false, isAdmin: false };
const venue = { id: "venue_123", propertyName: "Garden Banquet", propertyType: "Banquet Hall", listingType: "Venue", city: "Noida", state: "Uttar Pradesh" };
function request() { return new NextRequest("https://citiviser.test/api/host/claimable-venues/venue_123"); }
function setup(rows: unknown[] = [venue]) {
  let count = 0;
  const booking = { from: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis() };
  const lead = { from: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis() };
  const listing = { from: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis(), limit: vi.fn().mockResolvedValue(rows) };
  const select = vi.fn((projection?: Record<string, unknown>) => (++count === 1 ? booking : count === 2 ? lead : listing));
  listing.limit.mockImplementation(async () => rows.map((row) => {
    const safeRow: Record<string, unknown> = {};
    for (const key of Object.keys(select.mock.calls[2]?.[0] ?? {})) {
      safeRow[key] = (row as Record<string, unknown>)[key];
    }
    return safeRow;
  }));
  mocks.getDb.mockReturnValue({ select });
  return { select, listing };
}

describe("GET /api/host/claimable-venues/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuth.mockResolvedValue(caller);
    mocks.checkRateLimit.mockResolvedValue({ allowed: true, backendUnavailable: false, resetAt: Date.now() + 60_000 });
    mocks.getClientIP.mockReturnValue("203.0.113.14");
    mocks.notExists.mockReturnValue(sql`true`);
    setup();
  });

  it("requires an authenticated caller and does not query the database otherwise", async () => {
    mocks.requireAuth.mockRejectedValue(new Error("unauthorized"));
    const response = await GET(request(), { params: Promise.resolve({ id: "venue_123" }) });
    expect(response.status).toBe(401);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("requires verified email before returning the claim context", async () => {
    mocks.requireAuth.mockResolvedValue({ ...caller, emailVerified: false });
    const response = await GET(request(), { params: Promise.resolve({ id: "venue_123" }) });
    expect(response.status).toBe(403);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("rejects oversized IDs before database access", async () => {
    const response = await GET(request(), { params: Promise.resolve({ id: "x".repeat(121) }) });
    expect(response.status).toBe(400);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("fails closed when a rate-limit backend is unavailable", async () => {
    mocks.checkRateLimit.mockResolvedValueOnce({ allowed: false, backendUnavailable: true, resetAt: Date.now() + 60_000 });
    const response = await GET(request(), { params: Promise.resolve({ id: "venue_123" }) });
    expect(response.status).toBe(503);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("returns only a minimal claim projection and excludes owner, payout, images and guest data", async () => {
    const query = setup([{ ...venue, ownerUid: null, ownerEmail: "private@example.test", ownerPhone: "+919876543210", hostUpiId: "host@upi", images: ["https://secret.test/photo"], status: "published", deletedAt: null }]);
    const response = await GET(request(), { params: Promise.resolve({ id: "venue_123" }) });
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.venue).toEqual({ ...venue, claimable: true });
    const selectedColumns = Object.keys(query.select.mock.calls[2]?.[0] ?? {});
    expect(selectedColumns).not.toContain("ownerUid");
    expect(selectedColumns).not.toContain("ownerEmail");
    expect(selectedColumns).not.toContain("ownerPhone");
    expect(selectedColumns).not.toContain("hostUpiId");
    expect(selectedColumns).not.toContain("images");
    expect(selectedColumns).not.toContain("status");
    expect(body.venue).not.toHaveProperty("ownerEmail");
    expect(body.venue).not.toHaveProperty("ownerPhone");
    expect(body.venue).not.toHaveProperty("hostUpiId");
    expect(body.venue).not.toHaveProperty("images");
    expect(query.listing.limit).toHaveBeenCalledWith(1);
    expect(mocks.notExists).toHaveBeenCalledTimes(2);
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("returns 404 when the row is no longer claimable", async () => {
    setup([]);
    const response = await GET(request(), { params: Promise.resolve({ id: "venue_123" }) });
    expect(response.status).toBe(404);
  });
});
