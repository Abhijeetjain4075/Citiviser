import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  requireApiAuth: vi.fn(),
  checkRateLimit: vi.fn(),
  getClientIP: vi.fn(),
  verifyBlog: vi.fn(),
  captureMessage: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireApiAuth: mocks.requireApiAuth }));
vi.mock("@/lib/rateLimit", () => ({
  checkRateLimit: mocks.checkRateLimit,
  getClientIP: mocks.getClientIP,
}));
vi.mock("@/lib/groq", () => ({ verifyBlog: mocks.verifyBlog }));
vi.mock("@/lib/sentry", () => ({ captureMessage: mocks.captureMessage }));

import { POST } from "./route";

const body = {
  title: "A practical guide to choosing event venues",
  excerpt: "Questions to ask before booking.",
  body: "Event venue selection requires a transparent quote, capacity checks, accessibility review and a written host confirmation. ".repeat(3),
  category: "Venue Guide",
};

function request(payload: unknown = body, contentType = "application/json") {
  return new NextRequest("https://citiviser.test/api/verify-blog", {
    method: "POST",
    headers: { "content-type": contentType },
    body: JSON.stringify(payload),
  });
}

describe("POST /api/verify-blog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireApiAuth.mockResolvedValue({ uid: "author-123", email: "author@example.test" });
    mocks.checkRateLimit.mockResolvedValue({ allowed: true, resetAt: Date.now() + 60_000 });
    mocks.getClientIP.mockReturnValue("203.0.113.80");
    mocks.verifyBlog.mockResolvedValue({
      approved: false,
      reason: "Human editorial review remains required.",
      improvedExcerpt: "A concise excerpt.",
      seoTitle: "Event venue guide",
      seoKeywords: ["event venues"],
      scores: { seo: 80, aeo: 70, geo: 70, eeat: 70, readability: 80, overall: 74 },
    });
  });

  it("rejects unauthenticated requests before consuming quota", async () => {
    mocks.requireApiAuth.mockResolvedValue(new Response("Unauthorized", { status: 401 }));

    const response = await POST(request());

    expect(response.status).toBe(401);
    expect(mocks.checkRateLimit).not.toHaveBeenCalled();
    expect(mocks.verifyBlog).not.toHaveBeenCalled();
  });

  it("requires JSON media type", async () => {
    const response = await POST(request(body, "text/plain"));

    expect(response.status).toBe(415);
    expect(mocks.checkRateLimit).not.toHaveBeenCalled();
  });

  it("rejects unknown fields rather than forwarding them to the model", async () => {
    const response = await POST(request({ ...body, ownerUid: "victim" }));

    expect(response.status).toBe(400);
    expect(mocks.verifyBlog).not.toHaveBeenCalled();
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("returns 503 when the user quota backend is unavailable", async () => {
    mocks.checkRateLimit.mockResolvedValueOnce({
      allowed: false,
      backendUnavailable: true,
      resetAt: Date.now() + 60_000,
    });

    const response = await POST(request());

    expect(response.status).toBe(503);
    expect(mocks.verifyBlog).not.toHaveBeenCalled();
  });

  it("returns 429 when the user quota is exhausted", async () => {
    mocks.checkRateLimit.mockResolvedValueOnce({
      allowed: false,
      resetAt: Date.now() + 60_000,
    });

    const response = await POST(request());

    expect(response.status).toBe(429);
    expect(mocks.verifyBlog).not.toHaveBeenCalled();
  });

  it("returns an explicit unapproved/manual-review response when the AI provider fails", async () => {
    mocks.verifyBlog.mockRejectedValue(new Error("provider unavailable"));

    const response = await POST(request());
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result).toMatchObject({
      approved: false,
      reason: "AI review is unavailable; this content requires manual review.",
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
