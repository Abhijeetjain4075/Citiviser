import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  checkRateLimit: vi.fn(),
  getClientIP: vi.fn(),
  analyzeVenueImage: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireAuth: mocks.requireAuth }));
vi.mock("@/lib/rateLimit", () => ({
  checkRateLimit: mocks.checkRateLimit,
  getClientIP: mocks.getClientIP,
}));
vi.mock("@/lib/groq", () => ({ analyzeVenueImage: mocks.analyzeVenueImage }));

import { POST } from "./route";

const actor = { uid: "host-123", email: "host@example.test" };
const jpegBytes = Uint8Array.from([0xff, 0xd8, 0xff, 0x00, 0x01, 0x02]);
const trustedUrl = "https://res.cloudinary.com/demo/image/upload/v1/venue.jpg";

function request(imageUrl: string) {
  return new Request("https://citiviser.test/api/analyze-image", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ imageUrl }),
  }) as unknown as NextRequest;
}

function imageResponse(bytes: Uint8Array, mime = "image/jpeg") {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { "content-type": mime, "content-length": String(bytes.byteLength) },
  });
}

describe("POST /api/analyze-image", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    mocks.requireAuth.mockResolvedValue(actor);
    mocks.checkRateLimit.mockResolvedValue({ allowed: true, resetAt: Date.now() + 60_000 });
    mocks.getClientIP.mockReturnValue("203.0.113.30");
    mocks.analyzeVenueImage.mockResolvedValue({
      isVenue: true,
      qualityScore: 80,
      issues: [],
      suggestions: [],
      approved: true,
      summary: "Image quality assessed; property authenticity not verified.",
    });
  });

  it("rejects unauthenticated callers before rate limit and fetch work", async () => {
    mocks.requireAuth.mockRejectedValue(new Error("unauthorized"));
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await POST(request(trustedUrl));

    expect(response.status).toBe(401);
    expect(mocks.checkRateLimit).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects lookalike subdomains before fetching", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await POST(request("https://evil.res.cloudinary.com/demo/image/upload/venue.jpg"));

    expect(response.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.analyzeVenueImage).not.toHaveBeenCalled();
  });

  it("fails closed when the rate-limit backend is unavailable", async () => {
    mocks.checkRateLimit.mockResolvedValue({
      allowed: false,
      backendUnavailable: true,
      resetAt: Date.now() + 60_000,
    });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await POST(request(trustedUrl));

    expect(response.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects a MIME header that does not match the downloaded bytes", async () => {
    const fetchMock = vi.fn().mockResolvedValue(imageResponse(jpegBytes, "image/png"));
    vi.stubGlobal("fetch", fetchMock);

    const response = await POST(request(trustedUrl));

    expect(response.status).toBe(422);
    expect(mocks.analyzeVenueImage).not.toHaveBeenCalled();
  });

  it("passes verified image bytes to the vision model", async () => {
    const fetchMock = vi.fn().mockResolvedValue(imageResponse(jpegBytes));
    vi.stubGlobal("fetch", fetchMock);

    const response = await POST(request(trustedUrl));

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledWith(trustedUrl, expect.objectContaining({
      method: "GET",
      redirect: "error",
      cache: "no-store",
    }));
    expect(mocks.analyzeVenueImage).toHaveBeenCalledWith(
      `data:image/jpeg;base64,${Buffer.from(jpegBytes).toString("base64")}`,
    );
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("rejects non-JSON content types", async () => {
    const invalid = new Request("https://citiviser.test/api/analyze-image", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: JSON.stringify({ imageUrl: trustedUrl }),
    }) as unknown as NextRequest;

    const response = await POST(invalid);

    expect(response.status).toBe(415);
  });
});
