import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  dbAtomic: vi.fn(),
  getDb: vi.fn(),
  checkRateLimit: vi.fn(),
  dispatchNotification: vi.fn(),
  getUserById: vi.fn(),
  audit: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireAuth: mocks.requireAuth }));
vi.mock("@/db/client", () => ({
  dbAtomic: mocks.dbAtomic,
  getDb: mocks.getDb,
}));
vi.mock("@/db/repo/rateLimit", () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock("@/db/repo/notifications", () => ({ dispatchNotification: mocks.dispatchNotification }));
vi.mock("@/db/repo/users", () => ({ getUserById: mocks.getUserById }));
vi.mock("@/lib/audit", () => ({ audit: mocks.audit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import { cancelBooking, confirmBooking, hostRejectBooking, submitQuote } from "./booking";

function formData() {
  const data = new FormData();
  data.set("bookingId", "booking_abc123");
  data.set("reason", "Payment reference does not match the bank statement.");
  return data;
}

function quoteFormData() {
  const data = new FormData();
  data.set("leadId", "lead_abc123");
  data.set("hostQuoteAmount", "25000");
  data.set("hostQuote", "Quote details for the requested date.");
  data.set("timeSlot", "18:00");
  return data;
}


describe("host-only booking actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuth.mockResolvedValue({
      uid: "customer-123",
      email: "customer@example.test",
      isHost: false,
      isAdmin: false,
    });
    mocks.checkRateLimit.mockResolvedValue({
      allowed: false,
      resetAt: Date.now() + 60_000,
    });
    mocks.dbAtomic.mockRejectedValue(new Error("should not enter transaction"));
  });

  it("does not allow an ordinary customer to confirm a booking", async () => {
    const result = await confirmBooking(formData());

    expect(result).toMatchObject({ success: false, error: "Host access required." });
    expect(mocks.checkRateLimit).not.toHaveBeenCalled();
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("does not allow an ordinary customer to reject a UTR", async () => {
    const result = await hostRejectBooking(formData());

    expect(result).toMatchObject({ success: false, error: "Host access required." });
    expect(mocks.checkRateLimit).not.toHaveBeenCalled();
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("allows a verified host role to reach the rate-limited confirmation flow", async () => {
    mocks.requireAuth.mockResolvedValue({
      uid: "host-123",
      email: "host@example.test",
      isHost: true,
      isAdmin: false,
    });

    const result = await confirmBooking(formData());

    expect(result.success).toBe(false);
    expect(mocks.checkRateLimit).toHaveBeenCalledWith(expect.objectContaining({
      key: "booking:confirm:host-123",
      failClosed: true,
    }));
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("does not allow a customer to submit a host quote", async () => {
    const result = await submitQuote(quoteFormData());

    expect(result).toMatchObject({ success: false, error: "Host access required." });
    expect(mocks.getUserById).not.toHaveBeenCalled();
    expect(mocks.checkRateLimit).not.toHaveBeenCalled();
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("reports a limiter outage separately from a host confirmation quota", async () => {
    mocks.requireAuth.mockResolvedValue({
      uid: "host-123",
      email: "host@example.test",
      isHost: true,
      isAdmin: false,
    });
    mocks.checkRateLimit.mockResolvedValue({
      allowed: false,
      backendUnavailable: true,
      resetAt: Date.now() + 60_000,
    });

    const result = await confirmBooking(formData());

    expect(result).toMatchObject({
      success: false,
      error: "Booking confirmation is temporarily unavailable. Please retry shortly.",
    });
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("reports a limiter outage separately from a host UTR-rejection quota", async () => {
    mocks.requireAuth.mockResolvedValue({
      uid: "host-123",
      email: "host@example.test",
      isHost: true,
      isAdmin: false,
    });
    mocks.checkRateLimit.mockResolvedValue({
      allowed: false,
      backendUnavailable: true,
      resetAt: Date.now() + 60_000,
    });

    const result = await hostRejectBooking(formData());

    expect(result).toMatchObject({
      success: false,
      error: "UTR rejection is temporarily unavailable. Please retry shortly.",
    });
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("reports a limiter outage separately from a host quote quota", async () => {
    mocks.requireAuth.mockResolvedValue({
      uid: "host-123",
      email: "host@example.test",
      emailVerified: true,
      isHost: true,
      isAdmin: false,
    });
    mocks.getUserById.mockResolvedValue({
      id: "host-123",
      email: "host@example.test",
      deletedAt: null,
    });
    mocks.checkRateLimit.mockResolvedValue({
      allowed: false,
      backendUnavailable: true,
      resetAt: Date.now() + 60_000,
    });

    const result = await submitQuote(quoteFormData());

    expect(result).toMatchObject({
      success: false,
      error: "Quote submission is temporarily unavailable. Please retry shortly.",
    });
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("reports a limiter outage separately from a guest cancellation quota", async () => {
    mocks.requireAuth.mockResolvedValue({
      uid: "guest-123",
      email: "guest@example.test",
      isHost: false,
      isAdmin: false,
    });
    mocks.checkRateLimit.mockResolvedValue({
      allowed: false,
      backendUnavailable: true,
      resetAt: Date.now() + 60_000,
    });

    const result = await cancelBooking(formData());

    expect(result).toMatchObject({
      success: false,
      error: "Cancellation is temporarily unavailable. Please retry shortly.",
    });
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("allows an administrator to reach the rate-limited UTR rejection flow", async () => {
    mocks.requireAuth.mockResolvedValue({
      uid: "admin-123",
      email: "admin@example.test",
      isHost: false,
      isAdmin: true,
    });

    const result = await hostRejectBooking(formData());

    expect(result.success).toBe(false);
    expect(mocks.checkRateLimit).toHaveBeenCalledWith(expect.objectContaining({
      key: "booking:reject:admin-123",
      failClosed: true,
    }));
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });
});
