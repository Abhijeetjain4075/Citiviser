// db/repo/blogs.ts — Blog content data access
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "../client";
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
  const db = getDb();
  const update: any = { ...patch, updatedAt: new Date() };
  if (patch.status === "published") {
    update.publishedAt = new Date();
  }
  await db.update(blogs).set(update).where(eq(blogs.id, id));
}

export async function publishBlog(id: string) {
  return updateBlog(id, { status: "published" });
}

export async function softDeleteBlog(id: string) {
  const db = getDb();
  await db
    .update(blogs)
    .set({ deletedAt: new Date(), status: "rejected" as any })
    .where(eq(blogs.id, id));
}

export async function getBlogById(id: string) {
  const db = getDb();
  const rows = await db.select().from(blogs).where(eq(blogs.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function getAdjacentBlogs(_publishedAt: Date | string, id: string) {
  const db = getDb();
  // Compare the database's native (published_at, id) tuple. Converting a
  // timestamptz to JavaScript Date truncates sub-millisecond precision and
  // can make the current article appear as its own adjacent result.
  const currentPosition = sql`(
    SELECT ${blogs.publishedAt}, ${blogs.id}
    FROM ${blogs}
    WHERE ${blogs.id} = ${id}
  )`;
  const published = and(eq(blogs.status, "published"), isNull(blogs.deletedAt));
  const [prevRows, nextRows] = await Promise.all([
    db.select().from(blogs)
      .where(and(published, sql`(${blogs.publishedAt}, ${blogs.id}) < ${currentPosition}`))
      .orderBy(desc(blogs.publishedAt), desc(blogs.id)).limit(1),
    db.select().from(blogs)
      .where(and(published, sql`(${blogs.publishedAt}, ${blogs.id}) > ${currentPosition}`))
      .orderBy(blogs.publishedAt, blogs.id).limit(1),
  ]);
  return { prev: (prevRows[0] ?? null) as any, next: (nextRows[0] ?? null) as any };
}

export async function getBlogBySlug(slug: string) {
  const db = getDb();
  const rows = await db
    .select()
    .from(blogs)
    .where(and(
      eq(blogs.slug, slug),
      eq(blogs.status, "published"),
      isNull(blogs.deletedAt),
    ))
    .limit(1);
  const blog = rows[0] ?? null;
  // Second guard in application code: unpublish/draft transitions must never
  // expose content just because a query predicate is later changed or removed.
  if (!blog || blog.status !== "published" || blog.deletedAt !== null) return null;
  return blog;
}

export async function listPublishedBlogs(filter: { category?: string; limit?: number; offset?: number } = {}) {
  const db = getDb();
  const conds: any[] = [eq(blogs.status, "published"), isNull(blogs.deletedAt)];
  if (filter.category) conds.push(eq(blogs.category, filter.category as any));
  return db
    .select()
    .from(blogs)
    .where(and(...conds))
    .orderBy(desc(blogs.publishedAt))
    .limit(filter.limit ?? 50)
    .offset(filter.offset ?? 0);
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
