"use server";
// app/actions/blog.ts — Citiviser Blog Server Actions (Postgres-backed)
//
// MIGRATION: was on Firestore, now on Drizzle/Postgres (Neon).
// All DB writes go through dbAtomic() for ACID compliance.

import { revalidatePath } from "next/cache";
import { eq, and, gte, sql } from "drizzle-orm";
import { dbAtomic, getDb } from "@/db/client";
import { blogs, moderationLogs } from "@/db/schema";
import { generateId } from "@/lib/id";
import { verifyBlog } from "@/lib/groq";
import { calcReadTime } from "@/lib/utils";
import { requireAdmin } from "@/lib/auth";
import { pingWebSubHub } from "@/lib/rankEngine";
import type { ActionResult } from "@/types";
import { z } from "zod";

const BlogSchema = z.object({
  title:       z.string().trim().min(10, "Title too short").max(80, "Title too long for SEO"),
  excerpt:     z.string().trim().min(20, "Excerpt too short").max(160, "Excerpt exceeds SEO limits"),
  body:        z.string().trim().min(200, "Article must be at least 200 characters for Topical Authority"),
  category:    z.string().trim().min(1, "Category is required"),
  coverImage:  z.string().trim().url("Invalid image URL").optional().or(z.literal("")),
  tags:        z.string().trim().optional(),
  authorUid:   z.string().trim().min(1, "Author UID missing"),
  authorName:  z.string().trim().min(1, "Author Name missing"),
  authorEmail: z.string().trim().email("Invalid email").optional().or(z.literal("")),
  authorPhoto: z.string().trim().optional().or(z.literal("")),
});

const generateSecureSlug = (title: string) => {
  const base = title.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const randomStr = Math.random().toString(36).substring(2, 7);
  return `${base}-${randomStr}`;
};

export async function submitBlog(formData: FormData): Promise<ActionResult<{ slug: string; approved: boolean }>> {
  const raw = {
    title:       formData.get("title")?.toString() || "",
    excerpt:     formData.get("excerpt")?.toString() || "",
    body:        formData.get("body")?.toString() || "",
    category:    formData.get("category")?.toString() || "",
    coverImage:  formData.get("coverImage")?.toString() || "",
    tags:        formData.get("tags")?.toString() || "",
    authorUid:   formData.get("authorUid")?.toString() || "",
    authorName:  formData.get("authorName")?.toString() || "",
    authorEmail: formData.get("authorEmail")?.toString() || "",
    authorPhoto: formData.get("authorPhoto")?.toString() || "",
  };

  const parsed = BlogSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
  const data = parsed.data;

  // FIX P1-7: per-author blog rate limit
  try {
    const db = getDb();
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recent = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(blogs)
      .where(and(eq(blogs.authorUid, data.authorUid), gte(blogs.createdAt, oneDayAgo)));
    if ((recent[0]?.count ?? 0) >= 3) {
      return { success: false, error: "You've submitted 3 blogs in the last 24 hours. Please wait before submitting another." };
    }
  } catch (err: any) {
    console.error("[Blog Engine] Rate limit check failed:", err);
  }

  let aiResult;
  try {
    aiResult = await verifyBlog({
      title: data.title, excerpt: data.excerpt, body: data.body, category: data.category,
    });
  } catch (error: any) {
    console.error("[Blog Engine] AI Verification Network Error:", error);
    aiResult = {
      approved: false,
      reason: "AI Engine timeout — queued for manual human review.",
      improvedExcerpt: data.excerpt,
      seoTitle: data.title,
      seoKeywords: [],
      scores: { seo: 0, aeo: 0, geo: 0, eeat: 0, readability: 0, overall: 0 },
    };
  }

  const slug     = generateSecureSlug(data.title);
  const readTime = calcReadTime(data.body);
  const tags     = data.tags ? data.tags.replace(/#/g, "").split(",").map((t) => t.trim().toLowerCase()).filter(Boolean) : [];
  const now      = new Date();

  const isAiDown = aiResult.reason.includes("timeout") || aiResult.reason.includes("unavailable");
  const status   = aiResult.approved ? "published" : (isAiDown ? "pending" : "rejected");

  try {
    const finalSlug = await dbAtomic(async (tx) => {
      // Slug collision guard
      const existing = await tx.select({ slug: blogs.slug }).from(blogs).where(eq(blogs.slug, slug)).limit(1);
      const actualSlug = existing.length > 0
        ? `${slug}-${Math.random().toString(36).substring(2, 5)}`
        : slug;

      const blogId = generateId("blog");
      await tx.insert(blogs).values({
        id:          blogId,
        slug:        actualSlug,
        title:       data.title,
        seoTitle:    aiResult.seoTitle || `${data.title} | Citiviser`,
        excerpt:     aiResult.improvedExcerpt || data.excerpt,
        body:        data.body,
        coverImage:  data.coverImage || null,
        category:    data.category as any,
        seoKeywords: tags,
        authorUid:   data.authorUid,
        authorName:  data.authorName,
        status,
        aiGenerated: true,
        aiPrompt:    data.title,
        aiModel:     "groq-llama",
        viewCount:   0,
        readTimeMin: readTime,
        publishedAt: aiResult.approved ? now : null,
        createdAt:   now,
        updatedAt:   now,
      });

      await tx.insert(moderationLogs).values({
        id:        generateId("mod"),
        type:      "blog_submission",
        docId:     actualSlug,
        authorUid: data.authorUid,
        decision:  status,
        reason:    aiResult.reason,
        scores:    aiResult.scores ?? null,
        createdAt: now,
      });

      return actualSlug;
    });

    if (status === "published") {
      revalidatePath("/blog", "page");
      revalidatePath("/", "layout");
      pingWebSubHub().catch((err) => console.error("[Blog Engine] WebSub Ping Failed:", err));
    }

    return { success: true, data: { slug: finalSlug, approved: aiResult.approved } };
  } catch (e: unknown) {
    console.error("[Blog Engine] Postgres Write Error:", e);
    return { success: false, error: "Database transaction failed. Please try again." };
  }
}

export async function deleteBlog(slugOrId: string): Promise<ActionResult> {
  try {
    await requireAdmin();
  } catch (authErr: unknown) {
    return {
      success: false,
      error: authErr instanceof Error ? authErr.message : "Unauthorized operation.",
    };
  }

  try {
    const db = getDb();
    await db
      .update(blogs)
      .set({ deletedAt: new Date(), status: "rejected" })
      .where(eq(blogs.slug, slugOrId));

    revalidatePath("/blog", "page");
    revalidatePath(`/blog/${slugOrId}`, "page");
    revalidatePath("/", "layout");
    pingWebSubHub().catch((err) => console.error("[Blog Engine] WebSub Deletion Ping Failed:", err));
    return { success: true };
  } catch (e: unknown) {
    console.error("[Blog Engine] Delete Blog Error:", e);
    return { success: false, error: "Failed to securely delete the record from the database." };
  }
}

export async function incrementBlogViews(slugOrId: string): Promise<void> {
  if (!slugOrId) return;
  try {
    const db = getDb();
    await db
      .update(blogs)
      .set({ viewCount: sql`${blogs.viewCount} + 1` })
      .where(eq(blogs.slug, slugOrId));
  } catch (e: unknown) {
    console.error(`[Blog Engine] Analytics pipeline failed for ${slugOrId}:`, e);
  }
}
