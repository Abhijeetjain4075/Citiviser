import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
  Groq: vi.fn(),
  groqCreate: vi.fn(),
  verifyBlog: vi.fn(),
  createBlog: vi.fn(),
  pingWebSubHub: vi.fn(),
}));

vi.mock("@/db/repo/rateLimit", () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock("groq-sdk", () => ({
  default: class GroqMock {
    chat = { completions: { create: mocks.groqCreate } };
    constructor(_options: { apiKey: string }) {
      mocks.Groq(_options);
    }
  },
}));
vi.mock("@/lib/groq", () => ({ verifyBlog: mocks.verifyBlog }));
vi.mock("@/db/repo/blogs", () => ({ createBlog: mocks.createBlog }));
vi.mock("@/lib/rankEngine", async () => {
  const actual = await vi.importActual<typeof import("@/lib/rankEngine")>("@/lib/rankEngine");
  return {
    ...actual,
    pingWebSubHub: mocks.pingWebSubHub,
  };
});

import { GET } from "./route";

function request(headers: Record<string, string> = {}) {
  return new Request("https://citiviser.test/api/cron/auto-blog", { headers });
}

function makeDraft(link: string) {
  const paragraph = "Event venue guests need clear budgets, safe access, host quotes, capacity details, dated terms, and written payment confirmation.";
  const body = [
    `Read the [venue planning guide](${link}) before making a booking decision.`,
    ...Array.from({ length: 100 }, () => paragraph),
    "## Frequently Asked Questions",
    "### How should a guest compare quotes?",
    "Compare inclusions, date, capacity, taxes, payment timing and written cancellation terms.",
    "### Is a submitted UTR proof of payment?",
    "No. The host must verify receipt in their own bank account before confirming.",
    "### Does Citiviser hold guest funds?",
    "No. The guest transfers funds directly to the host after accepting a quote.",
  ].join("\n\n");

  return {
    title: "A Practical Guide to Planning Event Venues",
    slug: "a-practical-guide-to-planning-event-venues",
    excerpt: "A practical guide to comparing event venues, written quotes, access and booking terms.",
    body,
    category: "Venue Guide",
    seoKeywords: ["event venues", "venue planning", "host quote"],
    imagePrompt: "Luxury Indian event venue interior",
    imageAltText: "An elegant event venue interior before a scheduled private event begins.",
  };
}

describe("GET /api/cron/auto-blog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.stubEnv("CRON_SECRET", "test-cron-secret");
    vi.stubEnv("GROQ_API_KEY", "test-groq-key");
    mocks.checkRateLimit.mockResolvedValue({
      allowed: true,
      resetAt: Date.now() + 24 * 60 * 60 * 1000,
    });
    mocks.Groq.mockReset();
    mocks.verifyBlog.mockResolvedValue({
      approved: true,
      reason: "AI content triage passed; human editorial approval is still required.",
      improvedExcerpt: "A concise excerpt.",
      seoTitle: "Event venue planning",
      seoKeywords: ["event venues"],
    });
    mocks.createBlog.mockResolvedValue("blog_pending_123");
  });

  it("rejects an invalid bearer without consuming the global quota", async () => {
    const response = await GET(request({ authorization: "Bearer invalid" }));

    expect(response.status).toBe(401);
    expect(mocks.checkRateLimit).not.toHaveBeenCalled();
    expect(mocks.Groq).not.toHaveBeenCalled();
    expect(mocks.createBlog).not.toHaveBeenCalled();
  });

  it("fails closed when the global generation limiter is unavailable", async () => {
    mocks.checkRateLimit.mockResolvedValue({
      allowed: false,
      backendUnavailable: true,
      resetAt: Date.now() + 60_000,
    });

    const response = await GET(request({ authorization: "Bearer test-cron-secret" }));

    expect(response.status).toBe(503);
    expect(mocks.Groq).not.toHaveBeenCalled();
    expect(mocks.groqCreate).not.toHaveBeenCalled();
    expect(mocks.createBlog).not.toHaveBeenCalled();
  });

  it("enforces one global AI generation per day before creating a Groq client", async () => {
    mocks.checkRateLimit.mockResolvedValue({
      allowed: false,
      resetAt: Date.now() + 60_000,
    });

    const response = await GET(request({ authorization: "Bearer test-cron-secret" }));

    expect(response.status).toBe(429);
    expect(mocks.checkRateLimit).toHaveBeenCalledWith(expect.objectContaining({
      key: "auto-blog:global",
      max: 1,
      windowMs: 24 * 60 * 60 * 1000,
      failClosed: true,
    }));
    expect(mocks.Groq).not.toHaveBeenCalled();
    expect(mocks.createBlog).not.toHaveBeenCalled();
  });

  it("maps the requested venue SEO topic to an editorial enum and saves only pending", async () => {
    mocks.groqCreate.mockImplementation(async (payload: {
      messages: Array<{ role: string; content: string }>;
    }) => {
      const systemPrompt = payload.messages[0].content;
      const link = systemPrompt.match(/\[[^\]]+\]\(([^)]+)\)/)?.[1];
      if (!link) throw new Error("Expected required SEO link in system prompt.");
      return {
        choices: [{ message: { content: JSON.stringify(makeDraft(link)) } }],
      };
    });

    const response = await GET(request({ authorization: "Bearer test-cron-secret" }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      success: true,
      status: "pending",
      message: "Blog generated and queued for manual review. Not published.",
    });
    expect(mocks.verifyBlog).toHaveBeenCalledWith(expect.objectContaining({
      category: "Venue Guide",
    }));
    expect(mocks.createBlog).toHaveBeenCalledWith(expect.objectContaining({
      category: "Venue Guide",
      status: "pending",
      authorUid: null,
      aiGenerated: true,
    }));
    expect(mocks.createBlog.mock.calls[0][0].publishedAt).toBeUndefined();
  });
});
