import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  headers: vi.fn(),
  dbAtomic: vi.fn(),
  checkRateLimit: vi.fn(),
  getOptionalCaller: vi.fn(),
  dispatchNotification: vi.fn(),
  generateId: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: mocks.headers }));
vi.mock("@/db/client", () => ({ dbAtomic: mocks.dbAtomic }));
vi.mock("@/db/repo/rateLimit", () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock("@/lib/auth", () => ({ getOptionalCaller: mocks.getOptionalCaller }));
vi.mock("@/db/repo/notifications", () => ({ dispatchNotification: mocks.dispatchNotification }));
vi.mock("@/lib/id", () => ({ generateId: mocks.generateId }));

import { submitLead } from "./leads";

const venue = {
  id: "venue_live_123",
  status: "published",
  deletedAt: null,
  ownerUid: "host-123",
  ownerEmail: "host@example.test",
  ownerName: "Host",
  ownerPhone: "9876543210",
  hostUpiId: "host@upi",
  propertyName: "Garden Banquet",
  minGuestCapacity: 50,
  maxGuestCapacity: 300,
};

const payload = {
  venueId: "venue_live_123",
  guestName: "Guest Example",
  guestPhone: "9876543210",
  eventDate: "2099-06-15",
  guestCount: 100,
  eventType: "Wedding",
};

function setup(venueRows: unknown[] = [venue]) {
  const lock = vi.fn().mockResolvedValue(venueRows);
  const limit = vi.fn().mockReturnValue({ for: lock });
  const query = {
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit,
  };
  const values = vi.fn().mockResolvedValue(undefined);
  const tx = {
    select: vi.fn(() => query),
    insert: vi.fn(() => ({ values })),
  };

  mocks.dbAtomic.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback(tx));
  return { tx, lock, values, limit };
}

describe("submitLead venue serialization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.headers.mockResolvedValue(new Headers({ "x-vercel-forwarded-for": "203.0.113.10" }));
    mocks.checkRateLimit.mockResolvedValue({
      allowed: true, remaining: 10, resetAt: Date.now() + 60_000, backendUnavailable: false,
    });
    mocks.getOptionalCaller.mockResolvedValue(null);
    mocks.dispatchNotification.mockResolvedValue(undefined);
    mocks.generateId.mockReturnValue("lead_generated_123");
  });

  it("locks the venue row and inserts the inquiry in the same transaction", async () => {
    const { tx, lock, values } = setup();

    const result = await submitLead(payload);

    expect(result).toEqual({
      success: true,
      data: { leadId: "lead_generated_123", venueName: "Garden Banquet" },
    });
    expect(mocks.dbAtomic).toHaveBeenCalledTimes(1);
    expect(tx.select).toHaveBeenCalledTimes(1);
    expect(lock).toHaveBeenCalledWith("update");
    expect(values).toHaveBeenCalledWith(expect.objectContaining({
      id: "lead_generated_123",
      venueId: venue.id,
      ownerUid: venue.ownerUid,
      status: "new",
      guestUid: null,
    }));
    expect(mocks.dispatchNotification).toHaveBeenCalledWith(expect.objectContaining({
      uid: venue.ownerUid,
      link: "/host/quote/lead_generated_123",
    }));
  });

  it("does not create an inquiry for ownerless or unpublished inventory", async () => {
    const { tx, values } = setup([{ ...venue, ownerUid: null }]);

    const result = await submitLead(payload);

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/not accepting inquiries/i);
    expect(tx.insert).not.toHaveBeenCalled();
    expect(values).not.toHaveBeenCalled();
  });

  it("validates capacity from the row protected by the venue lock", async () => {
    const { tx, values } = setup([{ ...venue, maxGuestCapacity: 80 }]);

    const result = await submitLead(payload);

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/fits up to 80/i);
    expect(tx.insert).not.toHaveBeenCalled();
    expect(values).not.toHaveBeenCalled();
  });

  it("fails closed when the distributed rate-limit backend is unavailable", async () => {
    mocks.checkRateLimit.mockResolvedValueOnce({
      allowed: false, remaining: 0, resetAt: Date.now() + 60_000, backendUnavailable: true,
    });

    const result = await submitLead(payload);

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/temporarily unavailable/i);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("keeps the inquiry successful if the post-commit host notification fails", async () => {
    setup();
    mocks.dispatchNotification.mockRejectedValue(new Error("notification provider unavailable"));

    const result = await submitLead(payload);

    expect(result.success).toBe(true);
  });
});
