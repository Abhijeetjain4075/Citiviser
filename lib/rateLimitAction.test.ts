import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
}));

vi.mock("@/db/repo/rateLimit", () => ({
  checkRateLimit: mocks.checkRateLimit,
}));

import { enforceActionRateLimits, getActionClientIp, leadInquiryRateLimitChecks, utrSubmissionRateLimitChecks } from "./rateLimitAction";

const messages = {
  limited: "Too many requests.",
  unavailable: "Protection unavailable.",
};

describe("enforceActionRateLimits", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkRateLimit.mockResolvedValue({
      allowed: true,
      remaining: 3,
      resetAt: Date.now() + 60_000,
      backendUnavailable: false,
    });
  });

  it("forces every bucket to fail closed", async () => {
    const checks = [
      { key: "lead:venue:venue-1:203.0.113.1", max: 8, windowMs: 60_000 },
      { key: "lead:ip:203.0.113.1", max: 20, windowMs: 60_000 },
    ];

    await expect(enforceActionRateLimits(checks, messages)).resolves.toBeNull();

    expect(mocks.checkRateLimit).toHaveBeenCalledTimes(2);
    for (const call of mocks.checkRateLimit.mock.calls) {
      expect(call[0].failClosed).toBe(true);
    }
  });

  it("returns the quota message only when an available bucket is over quota", async () => {
    mocks.checkRateLimit
      .mockResolvedValueOnce({ allowed: true, remaining: 1, resetAt: Date.now() + 60_000, backendUnavailable: false })
      .mockResolvedValueOnce({ allowed: false, remaining: 0, resetAt: Date.now() + 60_000, backendUnavailable: false });

    await expect(enforceActionRateLimits([
      { key: "venue", max: 8, windowMs: 60_000 },
      { key: "ip", max: 20, windowMs: 60_000 },
    ], messages)).resolves.toEqual({ success: false, error: messages.limited });
  });

  it("returns unavailable when any rate-limit bucket cannot be verified", async () => {
    mocks.checkRateLimit
      .mockResolvedValueOnce({ allowed: false, remaining: 0, resetAt: Date.now(), backendUnavailable: false })
      .mockResolvedValueOnce({ allowed: false, remaining: 0, resetAt: Date.now(), backendUnavailable: true });

    await expect(enforceActionRateLimits([
      { key: "account", max: 5, windowMs: 60_000 },
      { key: "ip", max: 20, windowMs: 60_000 },
    ], messages)).resolves.toEqual({ success: false, error: messages.unavailable });
  });

  it("fails closed if the limiter unexpectedly throws", async () => {
    mocks.checkRateLimit.mockRejectedValue(new Error("database connection details"));

    await expect(enforceActionRateLimits([
      { key: "payment", max: 5, windowMs: 60_000 },
    ], messages)).resolves.toEqual({ success: false, error: messages.unavailable });
  });
});

describe("getActionClientIp", () => {
  it("prefers Vercel's trusted forwarding header", () => {
    const headers = new Headers({
      "x-vercel-forwarded-for": "203.0.113.10, 10.0.0.1",
      "x-forwarded-for": "198.51.100.1",
      "x-real-ip": "192.0.2.1",
    });
    expect(getActionClientIp(headers)).toBe("203.0.113.10");
  });

  it("falls back safely and caps the identifier length", () => {
    expect(getActionClientIp(new Headers({ "x-forwarded-for": "198.51.100.2, 10.0.0.1" }))).toBe("198.51.100.2");
    expect(getActionClientIp(new Headers({ "x-real-ip": "192.0.2.2" }))).toBe("192.0.2.2");
    expect(getActionClientIp(new Headers())).toBe("unknown");
    expect(getActionClientIp(new Headers({ "x-real-ip": "x".repeat(100) }))).toHaveLength(45);
  });
});

describe("lead and UTR rate-limit policies", () => {
  it("preserves the NAT-safe venue/IP inquiry budgets", () => {
    expect(leadInquiryRateLimitChecks("venue-123", "203.0.113.10")).toEqual([
      { key: "lead:v:venue-123:203.0.113.10", max: 8, windowMs: 60 * 60 * 1000 },
      { key: "lead:203.0.113.10", max: 20, windowMs: 60 * 60 * 1000 },
    ]);
  });

  it("limits payment-reference attempts by authenticated account and IP", () => {
    expect(utrSubmissionRateLimitChecks("guest-123", "203.0.113.10")).toEqual([
      { key: "utr:account:guest-123", max: 5, windowMs: 60 * 60 * 1000 },
      { key: "utr:ip:203.0.113.10", max: 20, windowMs: 60 * 60 * 1000 },
    ]);
  });
});
