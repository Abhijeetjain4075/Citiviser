// db/repo/blogs.ts — Blog content data access
import { and, desc, eq, isNull, sql, type SQL } from "drizzle-orm";
import { dbAtomic, getDb } from "../client";
import { assertBlogPublicationAllowed } from "@/lib/blogPublicationPolicy";
import { blogs } from "../schema";
import { generateId } from "@/lib/id";
import slugify from "slugify";

export interface CreateBlogInput {
  title:        string;
  slug?:        string;     // optional caller-provided slug (else derived from title+id)
  body:         string;
  excerpt?:     string;
  coverImage?:  string | null;
  category?:    "Venue Guide" | "Wedding Tips" | "Corporate Events"
              | "Travel & Stays" | "Host Guide" | "Platform Updates" | "City Spotlights";
  status?:      "draft" | "pending_review" | "pending" | "published" | "rejected";
  authorUid?:   string | null;
  authorName?:  string | null;
  publishedAt?: Date | null;
  aiGenerated?: boolean;
  aiPrompt?:    string;
  aiModel?:     string;
  subtitle?:    string;
  seoTitle?:       string;
  seoDescription?: string;
  seoKeywords?:    string[];
}

export async function createBlog(input: CreateBlogInput) {
  if (input.status === "published") {
    assertBlogPublicationAllowed({
      title: input.title,
      excerpt: input.excerpt,
      body: input.body,
    });
  }

  const db = getDb();
  const id = generateId("blog");
  const slug = input.slug ?? `${slugify(input.title, { lower: true, strict: true })}-${id.slice(-6)}`;
  const readTimeMin = Math.max(1, Math.round(input.body.split(/\s+/).length / 200));

  await db.insert(blogs).values({
    id,
    slug,
    title:        input.title,
    subtitle:     input.subtitle ?? null,
    body:         input.body,
    excerpt:      input.excerpt ?? null,
    coverImage:   input.coverImage ?? null,
    category:     input.category ?? null,
    status:       input.status ?? "draft",
    authorUid:    input.authorUid ?? null,
    authorName:   input.authorName ?? null,
    aiGenerated:  input.aiGenerated ?? false,
    aiPrompt:     input.aiPrompt ?? null,
    aiModel:      input.aiModel ?? null,
    seoTitle:       input.seoTitle ?? null,
    seoDescription: input.seoDescription ?? null,
    seoKeywords:    input.seoKeywords ?? [],
    readTimeMin,
    publishedAt:  input.publishedAt ?? (input.status === "published" ? new Date() : null),
  });
  return id;
}

export async function updateBlog(id: string, patch: Partial<CreateBlogInput> & { publishedAt?: Date | null }) {
  await dbAtomic(async (tx) => {
    // Lock and validate the current record in the same transaction as the
    // update. This also protects an already-published article when an editor
    // changes its title, excerpt, or body without changing its status.
    const rows = await tx
      .select({
        title: blogs.title,
        excerpt: blogs.excerpt,
        body: blogs.body,
        status: blogs.status,
        deletedAt: blogs.deletedAt,
      })
      .from(blogs)
      .where(eq(blogs.id, id))
      .limit(1)
      .for("update");
    const current = rows[0];
    if (!current) return;

    const nextStatus = patch.status ?? current.status;
    if (nextStatus === "published") {
      if (current.deletedAt) {
        throw new Error("A deleted blog cannot be republished.");
      }
      assertBlogPublicationAllowed({
        title: patch.title ?? current.title,
        excerpt: patch.excerpt ?? current.excerpt,
        body: patch.body ?? current.body,
      });
    }

    const update: Partial<typeof blogs.$inferInsert> = { ...patch, updatedAt: new Date() };
    if (patch.status === "published") {
      update.publishedAt = new Date();
    }
    await tx.update(blogs).set(update).where(eq(blogs.id, id));
  });
}

export async function publishBlog(id: string) {
  return updateBlog(id, { status: "published" });
}

export async function softDeleteBlog(id: string) {
  const db = getDb();
  await db
    .update(blogs)
    .set({ deletedAt: new Date(), status: "rejected" })
    .where(eq(blogs.id, id));
}

export async function hardDeleteBlog(id: string) {
  const db = getDb();
  await db.delete(blogs).where(eq(blogs.id, id));
}

export async function getBlogById(id: string) {
  const db = getDb();
  const rows = await db.select().from(blogs).where(eq(blogs.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function getAdjacentBlogs(publishedAt: Date | string, _id: string) {
  const db = getDb();
  const { and, lt, gt, asc, desc } = await import("drizzle-orm");
  const ts = publishedAt instanceof Date ? publishedAt : new Date(publishedAt);
  const [prevRows, nextRows] = await Promise.all([
    db.select().from(blogs)
      .where(and(eq(blogs.status, "published"), isNull(blogs.deletedAt), lt(blogs.publishedAt, ts)))
      .orderBy(desc(blogs.publishedAt)).limit(1),
    db.select().from(blogs)
      .where(and(eq(blogs.status, "published"), isNull(blogs.deletedAt), gt(blogs.publishedAt, ts)))
      .orderBy(asc(blogs.publishedAt)).limit(1),
  ]);
  return { prev: prevRows[0] ?? null, next: nextRows[0] ?? null };
}

export async function getBlogBySlug(slug: string) {
  const db = getDb();
  const rows = await db
    .select()
    .from(blogs)
    .where(and(eq(blogs.slug, slug), isNull(blogs.deletedAt)))
    .limit(1);
  return rows[0] ?? null;
}

export async function listPublishedBlogs(filter: { category?: string; limit?: number; offset?: number } = {}) {
  const db = getDb();
  const conds: SQL[] = [eq(blogs.status, "published"), isNull(blogs.deletedAt)];
  if (filter.category) {
    conds.push(eq(blogs.category, filter.category as typeof blogs.category.enumValues[number]));
  }
  return db
    .select()
    .from(blogs)
    .where(and(...conds))
    .orderBy(desc(blogs.publishedAt))
    .limit(filter.limit ?? 50)
    .offset(filter.offset ?? 0);
}
/**
 * Slug-only projection for sitemap / IndexNow sweeps. Keeps the SEO sweep from
 * loading every full article row (body included) into memory.
 */
export async function listPublishedBlogSlugs(limit = 2500) {
  const db = getDb();
  const safeLimit = Math.max(1, Math.min(Math.trunc(limit) || 2500, 2500));
  return db
    .select({ slug: blogs.slug })
    .from(blogs)
    .where(and(eq(blogs.status, "published"), isNull(blogs.deletedAt)))
    .orderBy(desc(blogs.publishedAt))
    .limit(safeLimit);
}

/**
 * Slug + timestamp projection for the sitemap.
 *
 * `listPublishedBlogs({ limit: 2000 })` selected every column — including the
 * full article body — for every published post, on every sitemap request.
 * The XML needs the slug and a last-modified date, nothing else.
 */
export async function listPublishedBlogSitemapEntries(limit = 50000) {
  const db = getDb();
  const safeLimit = Math.max(1, Math.min(Math.trunc(limit) || 50000, 50000));
  return db
    .select({ slug: blogs.slug, updatedAt: blogs.updatedAt, publishedAt: blogs.publishedAt })
    .from(blogs)
    .where(and(eq(blogs.status, "published"), isNull(blogs.deletedAt)))
    .orderBy(desc(blogs.publishedAt))
    .limit(safeLimit);
}

/** Atomic view-count increment. */
export async function incrementBlogViews(id: string): Promise<void> {
  try {
    const db = getDb();
    await db
      .update(blogs)
      .set({ viewCount: sql`${blogs.viewCount} + 1` })
      .where(eq(blogs.id, id));
  } catch (err) {
    console.error(`[Blog Engine] view-count increment failed for ${id}:`, err);
  }
}

// Add a try/catch wrapper to listPublishedBlogs so callers see a real error.
