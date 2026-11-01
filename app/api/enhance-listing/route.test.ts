import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  requireApiAuth: vi.fn(),
  checkRateLimit: vi.fn(),
  getClientIP: vi.fn(),
  enhanceVenueListing: vi.fn(),
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireApiAuth: mocks.requireApiAuth }));
vi.mock("@/lib/rateLimit", () => ({
  checkRateLimit: mocks.checkRateLimit,
  getClientIP: mocks.getClientIP,
}));
vi.mock("@/lib/groq", () => ({ enhanceVenueListing: mocks.enhanceVenueListing }));
vi.mock("@/lib/sentry", () => ({
  captureException: mocks.captureException,
  captureMessage: mocks.captureMessage,
}));

import { POST } from "./route";

const caller = { uid: "host-123", email: "host@example.test" };

function validPayload() {
  return {
    propertyName: "Example Event Venue",
    category: "Banquet Hall",
    location: "12 Example Road",
    city: "Delhi",
    minGuestCapacity: 50,
    maxGuestCapacity: 200,
    price: 25_000,
    amenities: ["Parking", "Air conditioning"],
    description: "A suitable venue description with enough detail for guests.",
  };
}

function request(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest("https://citiviser.test/api/enhance-listing", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

describe("POST /api/enhance-listing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireApiAuth.mockResolvedValue(caller);
    mocks.checkRateLimit.mockResolvedValue({ allowed: true, remaining: 19, resetAt: Date.now() + 60_000 });
    mocks.getClientIP.mockReturnValue("203.0.113.14");
    mocks.enhanceVenueListing.mockResolvedValue({
      approved: true,
      reason: "Copy enhancement only; no verification performed.",
      aiDescription: "Edited listing copy.",
      seoTitle: "Example Event Venue in Delhi",
      seoDescription: "Host-supplied venue details in Delhi.",
      seoKeywords: ["banquet hall", "Delhi"],
      score: 50,
    });
  });

  it("authenticates before consuming either rate-limit bucket", async () => {
    const authResponse = new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
    mocks.requireApiAuth.mockResolvedValue(authResponse);

    const response = await POST(request(validPayload()));

    expect(response.status).toBe(401);
    expect(mocks.checkRateLimit).not.toHaveBeenCalled();
    expect(mocks.enhanceVenueListing).not.toHaveBeenCalled();
  });

  it("applies independent fail-closed account and IP limits", async () => {
    mocks.checkRateLimit
      .mockResolvedValueOnce({ allowed: true, remaining: 10, resetAt: Date.now() + 60_000 })
      .mockResolvedValueOnce({ allowed: false, remaining: 0, resetAt: Date.now() + 60_000 });

    const response = await POST(request(validPayload()));

    expect(response.status).toBe(429);
    expect(mocks.checkRateLimit).toHaveBeenCalledTimes(2);
    expect(mocks.checkRateLimit).toHaveBeenCalledWith(expect.objectContaining({
      key: `enhance:account:${caller.uid}`,
      failClosed: true,
    }));
    expect(mocks.checkRateLimit).toHaveBeenCalledWith(expect.objectContaining({
      key: "enhance:ip:203.0.113.14",
      failClosed: true,
    }));
    expect(mocks.enhanceVenueListing).not.toHaveBeenCalled();
  });

  it("returns 503 when the fail-closed rate-limit store is unavailable", async () => {
    mocks.checkRateLimit
      .mockResolvedValueOnce({ allowed: false, remaining: 0, resetAt: Date.now(), backendUnavailable: true })
      .mockResolvedValueOnce({ allowed: false, remaining: 0, resetAt: Date.now(), backendUnavailable: true });

    const response = await POST(request(validPayload()));

    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBe("30");
    expect(mocks.enhanceVenueListing).not.toHaveBeenCalled();
  });

  it("enforces the streamed body limit, including bodies without Content-Length", async () => {
    const payload = { ...validPayload(), description: "x".repeat(66_000) };
    const response = await POST(request(payload));

    expect(response.status).toBe(413);
    expect(mocks.enhanceVenueListing).not.toHaveBeenCalled();
  });

  it("rejects invalid shape, unknown fields and inconsistent capacities", async () => {
    const extraField = await POST(request({ ...validPayload(), ownerUid: "attacker" }));
    expect(extraField.status).toBe(400);

    const capacityMismatch = await POST(request({
      ...validPayload(),
      minGuestCapacity: 250,
      maxGuestCapacity: 200,
    }));
    expect(capacityMismatch.status).toBe(400);

    const invalidAmenity = await POST(request({
      ...validPayload(),
      amenities: ["x".repeat(61)],
    }));
    expect(invalidAmenity.status).toBe(400);

    expect(mocks.enhanceVenueListing).not.toHaveBeenCalled();
  });

  it("passes only validated, bounded listing fields to the AI engine", async () => {
    const payload = validPayload();
    const response = await POST(request(payload));

    expect(response.status).toBe(200);
    expect(mocks.enhanceVenueListing).toHaveBeenCalledWith(payload);
    expect(response.headers.get("cache-control")).toBe("private, no-store, max-age=0");
  });

  it("returns a retryable service error instead of leaking provider errors", async () => {
    mocks.enhanceVenueListing.mockRejectedValue(new Error("provider secret/detail"));
    const response = await POST(request(validPayload()));

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "AI enhancement is temporarily unavailable." });
    expect(response.headers.get("retry-after")).toBe("30");
    expect(mocks.captureException).toHaveBeenCalled();
  });
});
