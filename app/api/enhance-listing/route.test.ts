import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  requireApiAuth: vi.fn(),
  enhanceVenueListing: vi.fn(),
  captureException: vi.fn(),
  captureMessage: vi.fn(),
  checkRateLimit: vi.fn(),
  getClientIP: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireApiAuth: mocks.requireApiAuth }));
vi.mock("@/lib/groq", () => ({ enhanceVenueListing: mocks.enhanceVenueListing }));
vi.mock("@/lib/sentry", () => ({
  captureException: mocks.captureException,
  captureMessage: mocks.captureMessage,
}));
vi.mock("@/lib/rateLimit", () => ({
  checkRateLimit: mocks.checkRateLimit,
  getClientIP: mocks.getClientIP,
}));

import { POST } from "./route";

const validPayload = {
  propertyName: "Garden Banquet",
  category: "Banquet Hall",
  location: "South Delhi",
  city: "New Delhi",
  minGuestCapacity: 50,
  maxGuestCapacity: 300,
  price: 85000,
  priceUnit: "per_event",
  amenities: ["Parking", "Air conditioning"],
  description: "A host-submitted venue description.",
};

function request(body: string, headers: Record<string, string> = { "content-type": "application/json" }) {
  return new Request("https://citiviser.test/api/enhance-listing", {
    method: "POST",
    headers,
    body,
  }) as unknown as NextRequest;
}

describe("POST /api/enhance-listing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireApiAuth.mockResolvedValue({ uid: "supabase-user-123" });
    mocks.checkRateLimit.mockResolvedValue({ allowed: true, resetAt: Date.now() + 60_000 });
    mocks.getClientIP.mockReturnValue("203.0.113.10");
    mocks.enhanceVenueListing.mockResolvedValue({
      approved: true,
      reason: "Copy reviewed; no property verification performed.",
      aiDescription: "A supplied-facts-only description.",
      seoTitle: "Garden Banquet in New Delhi",
      seoDescription: "A banquet venue in New Delhi.",
      seoKeywords: ["banquet hall", "New Delhi"],
      score: 80,
    });
  });

  it("authenticates before applying per-user and per-IP quotas", async () => {
    const unauthorized = new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
    mocks.requireApiAuth.mockResolvedValue(unauthorized);

    const response = await POST(request(JSON.stringify(validPayload)));

    expect(response.status).toBe(401);
    expect(mocks.checkRateLimit).not.toHaveBeenCalled();
    expect(mocks.enhanceVenueListing).not.toHaveBeenCalled();
  });

  it("applies independent account and IP limits with fail-closed policy", async () => {
    await POST(request(JSON.stringify(validPayload)));

    expect(mocks.checkRateLimit).toHaveBeenNthCalledWith(1, expect.objectContaining({
      key: "enhance:user:supabase-user-123",
      max: 8,
      failClosed: true,
    }));
    expect(mocks.checkRateLimit).toHaveBeenNthCalledWith(2, expect.objectContaining({
      key: "enhance:ip:203.0.113.10",
      max: 40,
      failClosed: true,
    }));
  });

  it("returns 503 rather than bypassing quotas when the limiter backend is unavailable", async () => {
    mocks.checkRateLimit.mockResolvedValue({
      allowed: false,
      backendUnavailable: true,
      resetAt: Date.now() + 60_000,
    });

    const response = await POST(request(JSON.stringify(validPayload)));

    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBeTruthy();
    expect(mocks.enhanceVenueListing).not.toHaveBeenCalled();
  });

  it("returns 429 when the account quota is exhausted", async () => {
    mocks.checkRateLimit.mockResolvedValueOnce({
      allowed: false,
      resetAt: Date.now() + 60_000,
    });

    const response = await POST(request(JSON.stringify(validPayload)));

    expect(response.status).toBe(429);
    expect(mocks.checkRateLimit).toHaveBeenCalledTimes(1);
    expect(mocks.enhanceVenueListing).not.toHaveBeenCalled();
  });

  it("rejects a non-JSON content type", async () => {
    const response = await POST(request(JSON.stringify(validPayload), { "content-type": "text/plain" }));

    expect(response.status).toBe(415);
    expect(mocks.enhanceVenueListing).not.toHaveBeenCalled();
  });

  it("rejects malformed JSON", async () => {
    const response = await POST(request("{not-json"));

    expect(response.status).toBe(400);
    expect(mocks.enhanceVenueListing).not.toHaveBeenCalled();
  });

  it("rejects unknown fields instead of forwarding arbitrary properties", async () => {
    const response = await POST(request(JSON.stringify({ ...validPayload, isAdmin: true })));

    expect(response.status).toBe(400);
    expect(mocks.enhanceVenueListing).not.toHaveBeenCalled();
  });

  it("rejects inconsistent capacity ranges", async () => {
    const response = await POST(request(JSON.stringify({
      ...validPayload,
      minGuestCapacity: 500,
      maxGuestCapacity: 300,
    })));

    expect(response.status).toBe(400);
    expect(mocks.enhanceVenueListing).not.toHaveBeenCalled();
  });

  it("enforces the byte limit on a chunked body without relying on Content-Length", async () => {
    const largePayload = JSON.stringify({
      ...validPayload,
      description: "x".repeat(70 * 1024),
    });
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(largePayload));
        controller.close();
      },
    });
    const chunkedRequest = new Request("https://citiviser.test/api/enhance-listing", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: stream,
      duplex: "half",
    } as RequestInit) as unknown as NextRequest;

    const response = await POST(chunkedRequest);

    expect(response.status).toBe(413);
    expect(mocks.enhanceVenueListing).not.toHaveBeenCalled();
  });

  it("passes only validated fields to the AI enhancement function", async () => {
    const response = await POST(request(JSON.stringify(validPayload)));

    expect(response.status).toBe(200);
    expect(mocks.enhanceVenueListing).toHaveBeenCalledWith(validPayload);
    expect(response.headers.get("cache-control")).toBe("no-store, max-age=0");
  });
});
