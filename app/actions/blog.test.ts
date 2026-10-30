import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  requireAdmin: vi.fn(),
  checkRateLimit: vi.fn(),
  headers: vi.fn(),
  getDb: vi.fn(),
  dbAtomic: vi.fn(),
  verifyBlog: vi.fn(),
  sanitizeUserHtml: vi.fn(),
  calcReadTime: vi.fn(),
  pingWebSubHub: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requireAuth: mocks.requireAuth,
  requireAdmin: mocks.requireAdmin,
}));
vi.mock("@/lib/rateLimit", () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock("next/headers", () => ({ headers: mocks.headers }));
vi.mock("@/db/client", () => ({
  getDb: mocks.getDb,
  dbAtomic: mocks.dbAtomic,
}));
vi.mock("@/lib/groq", () => ({ verifyBlog: mocks.verifyBlog }));
vi.mock("@/lib/sanitizeServer", () => ({ sanitizeUserHtml: mocks.sanitizeUserHtml }));
vi.mock("@/lib/utils", () => ({
  calcReadTime: mocks.calcReadTime,
}));
vi.mock("@/lib/rankEngine", () => ({ pingWebSubHub: mocks.pingWebSubHub }));

import { submitBlog } from "./blog";

const actor = {
  uid: "author-123",
  email: "author@example.test",
  emailVerified: true,
  name: "Author",
};

const aiResult = {
  approved: true,
  reason: "The content passed preliminary AI triage; human publication review is still required.",
  improvedExcerpt: "A concise, editorially improved excerpt.",
  seoTitle: "A practical venue planning guide",
  seoKeywords: ["venue planning", "New Delhi"],
  scores: { seo: 80, aeo: 80, geo: 80, eeat: 80, readability: 80, overall: 80 },
};

function formData() {
  const data = new FormData();
  data.set("title", "A Practical Guide to Choosing Event Venues");
  data.set("excerpt", "A useful guide to planning an event and selecting a suitable venue.");
  data.set("body", "Citiviser helps people explore event venues and stays. ".repeat(8));
  data.set("category", "Venue Guide");
  data.set("coverImage", "https://res.cloudinary.com/demo/image/upload/v1/venue.jpg");
  data.set("tags", "venues,planning");
  data.set("authorName", "Author");
  return data;
}

function setupSuccessfulDatabase(authorCount = 0) {
  const authorQuotaQuery = {
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockResolvedValue([{ count: authorCount }]),
  };
  mocks.getDb.mockReturnValue({
    select: vi.fn(() => authorQuotaQuery),
  });

  const slugSelect = {
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue([]),
  };
  const insertValues = vi.fn().mockResolvedValue(undefined);
  const tx = {
    select: vi.fn(() => slugSelect),
    insert: vi.fn(() => ({ values: insertValues })),
  };
  mocks.dbAtomic.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback(tx));
  return { authorQuotaQuery, tx, insertValues };
}

describe("submitBlog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuth.mockResolvedValue(actor);
    mocks.requireAdmin.mockRejectedValue(new Error("not used"));
    mocks.headers.mockResolvedValue(new Headers({ "x-vercel-forwarded-for": "203.0.113.50" }));
    mocks.checkRateLimit.mockResolvedValue({ allowed: true, resetAt: Date.now() + 60_000 });
    mocks.sanitizeUserHtml.mockImplementation((value: string) => value);
    mocks.calcReadTime.mockReturnValue(3);
    mocks.verifyBlog.mockResolvedValue(aiResult);
    setupSuccessfulDatabase();
  });

  it("fails closed when the distributed IP limiter is unavailable", async () => {
    mocks.checkRateLimit.mockResolvedValue({
      allowed: false,
      backendUnavailable: true,
      resetAt: Date.now() + 60_000,
    });

    const result = await submitBlog(formData());

    expect(result).toMatchObject({ success: false });
    expect((result as { error: string }).error).toContain("temporarily unavailable");
    expect(mocks.verifyBlog).not.toHaveBeenCalled();
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("rejects a real IP quota without invoking the AI verifier", async () => {
    mocks.checkRateLimit.mockResolvedValue({
      allowed: false,
      resetAt: Date.now() + 60_000,
    });

    const result = await submitBlog(formData());

    expect(result).toMatchObject({ success: false });
    expect((result as { error: string }).error).toContain("Too many submissions");
    expect(mocks.verifyBlog).not.toHaveBeenCalled();
  });

  it("fails closed when the per-author database quota query fails", async () => {
    mocks.getDb.mockReturnValue({
      select: vi.fn(() => ({
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockRejectedValue(new Error("database unavailable")),
      })),
    });

    const result = await submitBlog(formData());

    expect(result).toMatchObject({ success: false });
    expect((result as { error: string }).error).toContain("temporarily unavailable");
    expect(mocks.verifyBlog).not.toHaveBeenCalled();
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("rejects an author who has reached the daily quota before spending AI tokens", async () => {
    setupSuccessfulDatabase(3);

    const result = await submitBlog(formData());

    expect(result).toMatchObject({ success: false });
    expect((result as { error: string }).error).toContain("3 blogs");
    expect(mocks.verifyBlog).not.toHaveBeenCalled();
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("keeps AI-approved submissions pending human publication review", async () => {
    const { tx, insertValues } = setupSuccessfulDatabase(0);

    const result = await submitBlog(formData());

    expect(result).toMatchObject({
      success: true,
      data: { approved: true, pending: true },
    });
    expect(tx.insert).toHaveBeenCalledTimes(2);
    const blogValues = insertValues.mock.calls[0][0];
    expect(blogValues.status).toBe("pending");
    expect(blogValues.publishedAt).toBeNull();
  });
});
