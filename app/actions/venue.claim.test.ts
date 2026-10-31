import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  revalidatePath: vi.fn(),
  getDb: vi.fn(),
  dbAtomic: vi.fn(),
  requireAuth: vi.fn(),
  requireAdmin: vi.fn(),
  promoteHostRole: vi.fn(),
  getUserById: vi.fn(),
  checkRateLimit: vi.fn(),
  dispatchNotification: vi.fn(),
  enhanceVenueListing: vi.fn(),
  makeSlug: vi.fn(),
  pingWebSubHub: vi.fn(),
  audit: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/db/client", () => ({ getDb: mocks.getDb, dbAtomic: mocks.dbAtomic }));
vi.mock("@/lib/auth", () => ({ requireAuth: mocks.requireAuth, requireAdmin: mocks.requireAdmin }));
vi.mock("@/lib/hostRole", () => ({ promoteHostRole: mocks.promoteHostRole }));
vi.mock("@/db/repo/users", () => ({ getUserById: mocks.getUserById }));
vi.mock("@/lib/rateLimit", () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock("@/db/repo/notifications", () => ({ dispatchNotification: mocks.dispatchNotification }));
vi.mock("@/lib/groq", () => ({ enhanceVenueListing: mocks.enhanceVenueListing }));
vi.mock("@/lib/utils", async (importOriginal) => { const actual = await importOriginal<typeof import("@/lib/utils")>(); return { ...actual, makeSlug: mocks.makeSlug }; });
vi.mock("@/lib/rankEngine", () => ({ pingWebSubHub: mocks.pingWebSubHub }));
vi.mock("@/lib/audit", () => ({ audit: mocks.audit }));

import { claimVenue } from "./venue";

const caller = { uid: "supabase-host-123", email: "host@example.test", emailVerified: true, isAdmin: false, isHost: false, name: "Host" };
const profile = { id: caller.uid, email: caller.email, deletedAt: null };
const venue = {
  id: "venue_123", status: "unclaimed", ownerUid: null, deletedAt: null,
  propertyName: "Legacy Garden", images: ["https://res.cloudinary.com/citiviser/image/upload/legacy.jpg"],
  coverImage: null,
};
const fields: Record<string, string | string[]> = {
  venueId: "venue_123", propertyName: "Legacy Garden Banquet",
  description: "A verified-by-host venue description with enough detail.",
  location: "Sector 18, Noida, Uttar Pradesh", city: "Noida", state: "Uttar Pradesh",
  pincode: "201301", price: "85000", capacity: "300", ownerPhone: "+919876543210",
  upiId: "legacyhost@upi", listingType: "Venue",
};
function formData(overrides: Record<string, string> = {}) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ ...fields, ...overrides })) data.set(key, value);
  data.append("amenities", "Parking");
  return data;
}
function setup(options: {
  bookings?: unknown[]; leads?: unknown[]; venueRows?: unknown[];
  profile?: unknown; profileError?: boolean; limitAllowed?: boolean; limitUnavailable?: boolean;
} = {}) {
  mocks.requireAuth.mockResolvedValue(caller);
  mocks.getUserById.mockResolvedValue(options.profile === undefined ? profile : options.profile);
  mocks.checkRateLimit.mockResolvedValue({
    allowed: options.limitAllowed ?? true,
    backendUnavailable: options.limitUnavailable ?? false,
    resetAt: Date.now() + 60_000,
  });
  mocks.promoteHostRole.mockResolvedValue(undefined);
  const venueQuery = { from: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), for: vi.fn().mockResolvedValue(options.venueRows ?? [venue]) };
  const bookingQuery = { from: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), for: vi.fn().mockResolvedValue(options.bookings ?? []) };
  const leadQuery = { from: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), for: vi.fn().mockResolvedValue(options.leads ?? []) };
  const updateWhere = vi.fn().mockResolvedValue(undefined);
  const set = vi.fn().mockReturnValue({ where: updateWhere });
  const update = vi.fn(() => ({ set }));
  let selectCount = 0;
  const tx = { select: vi.fn(() => (++selectCount === 1 ? venueQuery : selectCount === 2 ? bookingQuery : leadQuery)), update };
  mocks.dbAtomic.mockImplementation(async (callback: (tx: typeof tx) => Promise<unknown>) => callback(tx));
  mocks.getDb.mockReturnValue({});
  return { venueQuery, bookingQuery, leadQuery, update, set, updateWhere, tx };
}

describe("claimVenue security gates", () => {
  beforeEach(() => vi.clearAllMocks());

  it("requires a verified email before profile access or rate limiting", async () => {
    mocks.requireAuth.mockResolvedValue({ ...caller, emailVerified: false });
    const result = await claimVenue(formData());
    expect(result.success).toBe(false);
    expect(mocks.getUserById).not.toHaveBeenCalled();
    expect(mocks.promoteHostRole).not.toHaveBeenCalled();
  });

  it("rejects a deleted or mismatched canonical profile without linking by email", async () => {
    setup({ profile: { ...profile, email: "legacy@example.test" } });
    const result = await claimVenue(formData());
    expect(result.success).toBe(false);
    expect(mocks.promoteHostRole).not.toHaveBeenCalled();
  });

  it("fails closed when claim rate limiting is unavailable or exhausted", async () => {
    setup({ limitAllowed: false, limitUnavailable: true });
    const result = await claimVenue(formData());
    expect(result.success).toBe(false);
    expect(mocks.promoteHostRole).not.toHaveBeenCalled();
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("rejects an overlong venue ID before privileged role promotion", async () => {
    setup();
    const result = await claimVenue(formData({ venueId: "x".repeat(121) }));
    expect(result.success).toBe(false);
    expect(mocks.promoteHostRole).not.toHaveBeenCalled();
  });

  it("blocks a venue that is already owned, deleted or not in a claimable state", async () => {
    setup({ venueRows: [{ ...venue, ownerUid: "another-host" }] });
    const result = await claimVenue(formData());
    expect(result.success).toBe(false);
    expect(mocks.dbAtomic).toHaveBeenCalled();
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("blocks claims with an active booking before ownership or payout details change", async () => {
    const state = setup({ bookings: [{ id: "booking_1" }] });
    const result = await claimVenue(formData());
    expect(result.success).toBe(false);
    expect(state.set).not.toHaveBeenCalled();
  });

  it("blocks claims with an active guest lead or quote", async () => {
    const state = setup({ leads: [{ id: "lead_1" }] });
    const result = await claimVenue(formData());
    expect(result.success).toBe(false);
    expect(state.set).not.toHaveBeenCalled();
  });

  it("fails closed when there is no safe HTTPS image in the submitted or legacy gallery", async () => {
    const state = setup({ venueRows: [{ ...venue, images: ["javascript:alert(1)"], coverImage: "http://unsafe.test/photo.jpg" }] });
    const result = await claimVenue(formData());
    expect(result.success).toBe(false);
    expect(state.set).not.toHaveBeenCalled();
  });

  it("preserves only safe HTTPS images and submits the listing as pending moderation", async () => {
    const state = setup({ venueRows: [{ ...venue, status: "published", images: ["javascript:alert(1)", "https://res.cloudinary.com/citiviser/image/upload/safe.jpg"] }] });
    const result = await claimVenue(formData());
    expect(result.success).toBe(true);
    expect(mocks.promoteHostRole).toHaveBeenCalledWith(caller.uid, caller.isAdmin);
    expect(state.set).toHaveBeenCalledWith(expect.objectContaining({
      ownerUid: caller.uid,
      status: "pending",
      verified: false,
      coverImage: "https://res.cloudinary.com/citiviser/image/upload/safe.jpg",
      images: ["https://res.cloudinary.com/citiviser/image/upload/safe.jpg"],
    }));
  });
});
