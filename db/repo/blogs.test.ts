import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CreateBlogInput } from "./blogs";

const mocks = vi.hoisted(() => ({
  getDb: vi.fn(),
  dbAtomic: vi.fn(),
  generateId: vi.fn(),
}));

vi.mock("../client", () => ({
  getDb: mocks.getDb,
  dbAtomic: mocks.dbAtomic,
}));
vi.mock("@/lib/id", () => ({ generateId: mocks.generateId }));

import { createBlog, updateBlog } from "./blogs";
import { PAYMENT_BOOKING_CLARIFICATION } from "@/lib/blogPublicationPolicy";

const safeArticle = {
  title: "A practical guide to comparing event venues",
  excerpt: "A practical checklist for comparing venue details and host terms.",
  body: "Compare the written capacity, location, inclusions, cancellation terms, and the host's date availability before making a decision.",
  category: "Venue Guide" as const,
};

const paymentArticle = {
  ...safeArticle,
  title: "Understanding direct UPI advances",
  body: `A guest may pay an agreed UPI advance directly to the host after accepting a quote.\n\n${PAYMENT_BOOKING_CLARIFICATION}`,
};

function setupInsert() {
  const values = vi.fn().mockResolvedValue(undefined);
  const insert = vi.fn().mockReturnValue({ values });
  mocks.getDb.mockReturnValue({ insert });
  return { insert, values };
}

function setupAtomic(current: Record<string, unknown> | null) {
  const where = vi.fn().mockResolvedValue(undefined);
  const set = vi.fn().mockReturnValue({ where });
  const tx = {
    select: vi.fn(() => ({
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      for: vi.fn().mockResolvedValue(current ? [current] : []),
    })),
    update: vi.fn(() => ({ set })),
  };
  mocks.dbAtomic.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) =>
    callback(tx)
  );
  return { tx, set, where };
}

describe("blog publication repository guard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.generateId.mockReturnValue("blog_123456789");
  });

  it("rejects an unsupported public claim before opening the database", async () => {
    await expect(createBlog({
      ...safeArticle,
      title: "Citiviser's verified inventory",
      body: "Citiviser's verified inventory includes over 100 venues in Chandigarh.",
      status: "published",
    })).rejects.toThrow(/publication blocked by content policy/i);

    expect(mocks.getDb).not.toHaveBeenCalled();
    expect(mocks.generateId).not.toHaveBeenCalled();
  });

  it("rejects a payment article without the mandatory clarification", async () => {
    await expect(createBlog({
      ...safeArticle,
      title: "UPI advance payments explained",
      body: "Send a UPI advance after the host shares the payment details.",
      status: "published",
    })).rejects.toThrow(/Payment and booking clarification/i);

    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("allows a publication with the complete payment clarification", async () => {
    const db = setupInsert();

    const id = await createBlog({ ...paymentArticle, status: "published" });

    expect(id).toBe("blog_123456789");
    expect(db.insert).toHaveBeenCalledTimes(1);
    expect(db.values).toHaveBeenCalledWith(expect.objectContaining({
      status: "published",
      publishedAt: expect.any(Date),
    }));
  });

  it("keeps unreviewed payment drafts out of the public-policy gate", async () => {
    const db = setupInsert();

    await createBlog({
      ...safeArticle,
      title: "UPI advance payment draft",
      body: "Draft notes about UPI advances for the editorial reviewer.",
      status: "pending",
    });

    expect(db.values).toHaveBeenCalledWith(expect.objectContaining({ status: "pending" }));
  });

  it("validates the locked existing article before a pending-to-published transition", async () => {
    const db = setupAtomic({
      title: "UPI advance payment guide",
      excerpt: "A guide to advance payments.",
      body: "Guests pay a UPI advance after receiving a quote.",
      status: "pending",
      deletedAt: null,
    });

    await expect(updateBlog("blog_1", { status: "published" }))
      .rejects.toThrow(/Payment and booking clarification/i);
    expect(db.set).not.toHaveBeenCalled();
  });

  it("revalidates content changes to an already-published article", async () => {
    const db = setupAtomic({
      title: safeArticle.title,
      excerpt: safeArticle.excerpt,
      body: safeArticle.body,
      status: "published",
      deletedAt: null,
    });

    await expect(updateBlog("blog_1", {
      body: "Citiviser provides AI-verified fraud protection for every booking.",
    })).rejects.toThrow(/publication blocked by content policy/i);
    expect(db.set).not.toHaveBeenCalled();
  });

  it("allows a safe pending-to-published transition under the row lock", async () => {
    const db = setupAtomic({
      title: safeArticle.title,
      excerpt: safeArticle.excerpt,
      body: safeArticle.body,
      status: "pending",
      deletedAt: null,
    });

    await updateBlog("blog_1", { status: "published" });

    expect(db.tx.select).toHaveBeenCalledTimes(1);
    expect(db.tx.update).toHaveBeenCalledTimes(1);
    expect(db.set).toHaveBeenCalledWith(expect.objectContaining({
      status: "published",
      publishedAt: expect.any(Date),
    }));
  });

  it("refuses to republish a deleted article", async () => {
    const db = setupAtomic({
      title: safeArticle.title,
      excerpt: safeArticle.excerpt,
      body: safeArticle.body,
      status: "rejected",
      deletedAt: new Date(),
    });

    await expect(updateBlog("blog_1", { status: "published" }))
      .rejects.toThrow(/deleted blog cannot be republished/i);
    expect(db.set).not.toHaveBeenCalled();
  });
});
