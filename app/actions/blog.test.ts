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
  revalidatePath: vi.fn(),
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
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import { deleteBlogAsAdmin, publishBlogAsAdmin, submitBlog } from "./blog";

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


function adminPublishForm() {
  const data = new FormData();
  data.set("title", "A Practical Guide to Event Venue Planning");
  data.set("excerpt", "");
  data.set("content", "Event venues require clear budgets, accurate capacity details, accessibility checks, written quotes, cancellation terms and host confirmation. ".repeat(12));
  data.set("category", "Venue Guide");
  data.set("authorName", "Citiviser Editorial");
  data.set("coverImage", "https://res.cloudinary.com/demo/image/upload/v1/editorial-cover.jpg");
  return data;
}

function setupAdminPublishTransaction(options: { auditFailure?: boolean } = {}) {
  const insertValues = vi.fn().mockImplementation(() => {
    if (options.auditFailure && insertValues.mock.calls.length >= 2) {
      throw new Error("audit insert failed");
    }
    return Promise.resolve([]);
  });
  const tx = {
    insert: vi.fn(() => ({ values: insertValues })),
  };
  mocks.dbAtomic.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback(tx));
  return { tx, insertValues };
}

function setupAdminDeleteTransaction(
  rows: unknown[] = [{
    id: "blog_123",
    status: "published",
    deletedAt: null,
  }],
  options: { auditFailure?: boolean } = {},
) {
  const selectChain = {
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnValue({
      for: vi.fn().mockResolvedValue(rows),
    }),
  };
  const updateReturning = vi.fn().mockResolvedValue([{ id: "blog_123" }]);
  const updateWhere = vi.fn().mockReturnValue({ returning: updateReturning });
  const updateSet = vi.fn().mockReturnValue({ where: updateWhere });
  const insertValues = vi.fn().mockImplementation(() => {
    if (options.auditFailure) throw new Error("audit insert failed");
    return Promise.resolve([]);
  });
  const tx = {
    select: vi.fn(() => selectChain),
    update: vi.fn(() => ({ set: updateSet })),
    insert: vi.fn(() => ({ values: insertValues })),
  };
  mocks.dbAtomic.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback(tx));
  return { tx, updateSet, insertValues };
}

describe("admin editorial actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({
      uid: "admin-123",
      email: "admin@example.test",
      isAdmin: true,
      isHost: true,
    });
    mocks.sanitizeUserHtml.mockImplementation((value: string) => value);
    mocks.calcReadTime.mockReturnValue(5);
    mocks.pingWebSubHub.mockResolvedValue(undefined);
  });

  it("publishes validated, sanitized editorial content and audits it atomically", async () => {
    const { tx, insertValues } = setupAdminPublishTransaction();

    const result = await publishBlogAsAdmin(adminPublishForm());

    expect(result.success).toBe(true);
    expect(tx.insert).toHaveBeenCalledTimes(2);
    expect(insertValues).toHaveBeenCalledTimes(2);
    expect(insertValues.mock.calls[0][0]).toMatchObject({
      title: "A Practical Guide to Event Venue Planning",
      category: "Venue Guide",
      status: "published",
      authorUid: "admin-123",
      verifiedBy: "admin-123",
      aiGenerated: false,
    });
    expect(insertValues.mock.calls[1][0]).toMatchObject({
      actorUid: "admin-123",
      action: "blog.admin_published",
      targetType: "blog",
      metadata: expect.objectContaining({ status: "published", category: "Venue Guide" }),
    });
  });

  it("does not publish when an unapproved cover URL is supplied", async () => {
    const data = adminPublishForm();
    data.set("coverImage", "https://attacker.example/image.jpg");

    const result = await publishBlogAsAdmin(data);

    expect(result).toMatchObject({ success: false });
    expect((result as { error: string }).error).toContain("approved HTTPS image provider");
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("does not publish content outside the event venues and stays editorial scope", async () => {
    const data = adminPublishForm();
    data.set("title", "A General Utilities Guide");
    data.set("content", "Currency and generic utility advice for readers. ".repeat(30));

    const result = await publishBlogAsAdmin(data);

    expect(result).toMatchObject({ success: false });
    expect((result as { error: string }).error).toContain("event venues and stays");
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("does not report publication success if the audit insert fails", async () => {
    setupAdminPublishTransaction({ auditFailure: true });

    const result = await publishBlogAsAdmin(adminPublishForm());

    expect(result).toMatchObject({
      success: false,
      error: "The article could not be published. No publication was committed.",
    });
  });

  it("soft-deletes a blog and writes the audit event in the same transaction", async () => {
    const { tx, updateSet, insertValues } = setupAdminDeleteTransaction();

    const result = await deleteBlogAsAdmin("blog_123");

    expect(result).toEqual({ success: true });
    expect(updateSet).toHaveBeenCalledWith(expect.objectContaining({
      status: "rejected",
      deletedAt: expect.any(Date),
      updatedAt: expect.any(Date),
    }));
    expect(insertValues).toHaveBeenCalledWith(expect.objectContaining({
      actorUid: "admin-123",
      action: "blog.admin_deleted",
      targetType: "blog",
      targetId: "blog_123",
    }));
    expect(tx.update).toHaveBeenCalledTimes(1);
  });

  it("does not create an audit event or update when the blog does not exist", async () => {
    const { tx } = setupAdminDeleteTransaction([]);

    const result = await deleteBlogAsAdmin("blog_missing");

    expect(result).toMatchObject({ success: false, error: "Blog post not found." });
    expect(tx.update).not.toHaveBeenCalled();
    expect(tx.insert).not.toHaveBeenCalled();
  });

  it("does not report deletion success if the audit insert fails", async () => {
    setupAdminDeleteTransaction([{
      id: "blog_123",
      status: "published",
      deletedAt: null,
    }], { auditFailure: true });

    const result = await deleteBlogAsAdmin("blog_123");

    expect(result).toMatchObject({
      success: false,
      error: "The blog post could not be deleted. No deletion was committed.",
    });
  });
});

