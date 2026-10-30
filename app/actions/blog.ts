"use server";
// app/actions/blog.ts — Citiviser Blog Server Actions (Postgres-backed)
//
// SECURITY MODEL (v2):
//   • Author identity is ALWAYS derived from the verified Supabase session
//     (requireAuth). authorUid/authorName from the browser are treated as
//     untrusted display hints at most — the authoritative author is the
//     authenticated caller.
//   • Submission is rate-limited per caller (DB-backed, 3/day) and per IP
//     (distributed rate_limits table, 6/day) — the old per-spoofable-authorUid
//     limit was trivially bypassable.
//   • User-supplied HTML is sanitized SERVER-SIDE with an allowlist
//sanitizePure (dependency-free) before it is ever stored, and again at render
//     time by the client SafeHtml component (defense in depth).
//   • AI verification gate retained: approved → published, rejected →
//     rejected, AI-down → pending (manual review queue).

import { revalidatePath } from "next/cache";
import { eq, and, gte, sql } from "drizzle-orm";
import { dbAtomic, getDb } from "@/db/client";
import { auditLog, blogs, moderationLogs } from "@/db/schema";
import { generateId } from "@/lib/id";
import { verifyBlog } from "@/lib/groq";
import { calcReadTime } from "@/lib/utils";
import { requireAuth, requireAdmin } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rateLimit";
import { sanitizeUserHtml } from "@/lib/sanitizeServer";
import { pingWebSubHub } from "@/lib/rankEngine";
import { headers } from "next/headers";
import type { ActionResult } from "@/types";
import { z } from "zod";
import { isAllowedImageUrl, resolveCover } from "@/lib/cover";

const BlogSchema = z.object({
  title:       z.string().trim().min(10, "Title too short").max(80, "Title too long for SEO"),
  excerpt:     z.string().trim().min(20, "Excerpt too short").max(160, "Excerpt exceeds SEO limits"),
  body:        z.string().trim().min(200, "Article must be at least 200 characters for Topical Authority").max(60000),
  category:    z.string().trim().min(1, "Category is required").max(60),
  coverImage:  z.string().trim().url("Invalid image URL").optional().or(z.literal("")),
  tags:        z.string().trim().max(200).optional(),
});

// Only https image URLs are accepted for covers (GLM §21).
const httpsUrl = z.string().trim().url().refine((u) => {
  try { return new URL(u).protocol === "https:"; } catch { return false; }
}, "Cover image must be an https URL").optional().or(z.literal(""));

const generateSecureSlug = (title: string) => {
  const base = title.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70);
  const randomStr = Math.random().toString(36).substring(2, 7);
  return `${base}-${randomStr}`;
};

const AdminPublishBlogSchema = z.object({
  title: z.string().trim().min(10).max(80),
  excerpt: z.string().trim().min(20).max(160).optional().default(""),
  body: z.string().trim().min(1_000).max(60_000),
  category: z.enum([
    "Venue Guide",
    "Wedding Tips",
    "Corporate Events",
    "Travel & Stays",
    "Host Guide",
    "Platform Updates",
    "City Spotlights",
  ]),
  authorName: z.string().trim().min(2).max(80).default("Citiviser Editorial"),
  coverImage: z.string().trim().max(2048).optional().default(""),
}).strict();

export async function publishBlogAsAdmin(formData: FormData): Promise<ActionResult<{ id: string; slug: string }>> {
  let caller;
  try {
    caller = await requireAdmin();
  } catch {
    return { success: false, error: "Admin access required to publish editorial content." };
  }

  const parsed = AdminPublishBlogSchema.safeParse({
    title: formData.get("title"),
    excerpt: formData.get("excerpt") || "",
    body: formData.get("content"),
    category: formData.get("category"),
    authorName: formData.get("authorName") || "Citiviser Editorial",
    coverImage: formData.get("coverImage") || "",
  });
  if (!parsed.success) {
    return { success: false, error: "Please provide a valid title, excerpt, category and article body." };
  }

  const rawCover = parsed.data.coverImage;
  if (rawCover && !isAllowedImageUrl(rawCover)) {
    return { success: false, error: "Cover image must use an approved HTTPS image provider." };
  }

  const contentHaystack = `${parsed.data.title} ${parsed.data.body}`.toLowerCase();
  const topicTerms = ["venue", "banquet", "farmhouse", "wedding", "event", "resort", "marriage", "rooftop", "conference", "homestay", "lawn", "hotel", "stay"];
  if (!topicTerms.some((term) => contentHaystack.includes(term))) {
    return { success: false, error: "Direct publication is limited to event venues and stays editorial content." };
  }

  const sanitizedBody = sanitizeUserHtml(parsed.data.body).trim();
  if (sanitizedBody.length < 1_000) {
    return { success: false, error: "Article content is too short after sanitization." };
  }
  const excerpt = parsed.data.excerpt ||
    sanitizedBody.replace(/[#*_>\`\[\]()]/g, " ").replace(/\s+/g, " ").trim().slice(0, 155);
  if (excerpt.length < 20) {
    return { success: false, error: "A descriptive excerpt is required." };
  }

  const slug = generateSecureSlug(parsed.data.title);
  const coverImage = resolveCover(rawCover, parsed.data.category, slug);
  const now = new Date();
  const id = generateId("blog");

  try {
    await dbAtomic(async (tx) => {
      await tx.insert(blogs).values({
        id,
        slug,
        title: parsed.data.title,
        excerpt,
        body: sanitizedBody,
        coverImage,
        category: parsed.data.category,
        status: "published",
        authorUid: caller.uid,
        authorName: parsed.data.authorName,
        aiGenerated: false,
        seoTitle: parsed.data.title,
        seoDescription: excerpt,
        seoKeywords: [],
        readTimeMin: calcReadTime(sanitizedBody),
        publishedAt: now,
        verifiedBy: caller.uid,
        verifiedAt: now,
      });
      await tx.insert(auditLog).values({
        id: generateId("audit"),
        actorUid: caller.uid,
        actorEmail: caller.email,
        action: "blog.admin_published",
        targetType: "blog",
        targetId: id,
        metadata: {
          slug,
          category: parsed.data.category,
          bodyLength: sanitizedBody.length,
          status: "published",
        },
      });
    });

    revalidatePath("/admin");
    revalidatePath("/blog");
    void pingWebSubHub().catch((error) => {
      console.error("[blog:admin-publish] WebSub ping failed:", error instanceof Error ? error.name : "unknown");
    });
    return { success: true, data: { id, slug } };
  } catch (error) {
    console.error("[blog:admin-publish] Transaction failed:", error instanceof Error ? error.name : "unknown");
    return { success: false, error: "The article could not be published. No publication was committed." };
  }
}

export async function deleteBlogAsAdmin(blogId: string): Promise<ActionResult> {
  let caller;
  try {
    caller = await requireAdmin();
  } catch {
    return { success: false, error: "Admin access required to delete editorial content." };
  }

  const id = blogId.trim();
  if (!id || id.length > 120) return { success: false, error: "Invalid blog ID." };

  try {
    const result = await dbAtomic(async (tx) => {
      const rows = await tx.select({
        id: blogs.id,
        status: blogs.status,
        deletedAt: blogs.deletedAt,
      }).from(blogs).where(eq(blogs.id, id)).limit(1).for("update");
      const blog = rows[0];
      if (!blog || blog.deletedAt) return { kind: "missing" as const };
      if (blog.status === "rejected") return { kind: "unchanged" as const };

      const [updated] = await tx.update(blogs)
        .set({ deletedAt: new Date(), status: "rejected", updatedAt: new Date() })
        .where(and(eq(blogs.id, id), eq(blogs.status, blog.status), sql`${blogs.deletedAt} IS NULL`))
        .returning({ id: blogs.id });
      if (!updated) return { kind: "concurrent" as const };

      await tx.insert(auditLog).values({
        id: generateId("audit"),
        actorUid: caller.uid,
        actorEmail: caller.email,
        action: "blog.admin_deleted",
        targetType: "blog",
        targetId: id,
        metadata: { fromStatus: blog.status, toStatus: "rejected", deletedAt: true },
      });
      return { kind: "deleted" as const };
    });

    if (result.kind === "missing") return { success: false, error: "Blog post not found." };
    if (result.kind === "concurrent") return { success: false, error: "The blog post changed during deletion. Refresh and retry." };
    revalidatePath("/admin");
    revalidatePath("/blog");
    return { success: true };
  } catch (error) {
    console.error("[blog:admin-delete] Transaction failed:", error instanceof Error ? error.name : "unknown");
    return { success: false, error: "The blog post could not be deleted. No deletion was committed." };
  }
}

export async function submitBlog(formData: FormData): Promise<ActionResult<{ slug: string; approved: boolean; pending: boolean }>> {
  // ── 1. Authenticated authors only (was: fully public + spoofable author) ──
  let caller;
  try {
    caller = await requireAuth();
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : "Please sign in to submit an article." };
  }

  // ── 2. Distributed per-IP rate limit (6/day) — cannot be bypassed by
  //       rotating the authorUid field anymore ──
  try {
    const h = await headers();
    // Vercel-first IP parity with lib/rateLimit (proxies rotate x-forwarded-for).
    const ip = (
      h.get("x-vercel-forwarded-for")?.split(",")[0].trim() ||
      h.get("x-real-ip") ||
      h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      "unknown"
    ).slice(0, 45);
    const rl = await checkRateLimit({
      key: `blog-ip:${ip}`,
      max: 6,
      windowMs: 24 * 60 * 60 * 1000,
      failClosed: true,
    });
    if (!rl.allowed) {
      return {
        success: false,
        error: rl.backendUnavailable
          ? "Blog submissions are temporarily unavailable. Please retry shortly."
          : "Too many submissions from this network today. Please try again tomorrow.",
      };
    }
  } catch (err) {
    console.error("[Blog Engine] IP rate limit check failed:", err);
    return { success: false, error: "Blog submissions are temporarily unavailable. Please retry shortly." };
  }

  const raw = {
    title:       formData.get("title")?.toString() || "",
    excerpt:     formData.get("excerpt")?.toString() || "",
    body:        formData.get("body")?.toString() || "",
    category:    formData.get("category")?.toString() || "",
    coverImage:  formData.get("coverImage")?.toString() || "",
    tags:        formData.get("tags")?.toString() || "",
  };

  const parsed = BlogSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
  const coverParsed = httpsUrl.safeParse(parsed.data.coverImage);
  if (!coverParsed.success) return { success: false, error: "Cover image must be a valid https URL." };
  const { isAllowedImageUrl } = await import("@/lib/cover");
  if (coverParsed.data && !isAllowedImageUrl(coverParsed.data)) {
    return { success: false, error: "Cover must be hosted on Cloudinary, Unsplash, Google, or Pollinations (https)." };
  }
  const data = { ...parsed.data, coverImage: coverParsed.data };

  // ── 3. Per-author rate limit keyed on the VERIFIED uid (3/day) ──
  try {
    const db = getDb();
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recent = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(blogs)
      .where(and(eq(blogs.authorUid, caller.uid), gte(blogs.createdAt, oneDayAgo)));
    if ((recent[0]?.count ?? 0) >= 3) {
      return { success: false, error: "You've submitted 3 blogs in the last 24 hours. Please wait before submitting another." };
    }
  } catch (err: unknown) {
    console.error("[Blog Engine] Author rate limit check failed:", err);
    return { success: false, error: "Blog submissions are temporarily unavailable. Please retry shortly." };
  }

  // ── 4. SECURITY: sanitize user HTML server-side BEFORE storage ──
  const safeBody = sanitizeUserHtml(data.body);

  let aiResult;
  try {
    aiResult = await verifyBlog({
      title: data.title, excerpt: data.excerpt, body: safeBody, category: data.category,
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
  const readTime = calcReadTime(safeBody);
  const tags     = data.tags ? data.tags.replace(/#/g, "").split(",").map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 10) : [];
  const now      = new Date();

  // AI moderation is not a factuality check. Keep every author submission
  // private until a human reviewer explicitly publishes it.
  const status = "pending";

  // ── 5. Author identity: verified session, with client display-name as
  //       non-authoritative fallback ──
  const authorName = (formData.get("authorName")?.toString() || "").trim().slice(0, 80)
    || caller.name
    || caller.email?.split("@")[0]
    || "Citiviser Author";

  try {
    const finalSlug = await dbAtomic(async (tx) => {
      // Slug collision guard (inside the tx, but the slug has random suffix
      // entropy so collision risk is negligible)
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
        body:        safeBody,                 // ← sanitized before persistence
        coverImage:  data.coverImage || null,
        category:    data.category as any,
        seoKeywords: tags,
        authorUid:   caller.uid,               // ← verified identity
        authorName,
        status,
        aiGenerated: false,                    // human-submitted (auto-blog sets its own flag)
        aiModel:     "groq-verifier",
        viewCount:   0,
        readTimeMin: readTime,
        publishedAt: null,
        createdAt:   now,
        updatedAt:   now,
      });

      await tx.insert(moderationLogs).values({
        id:        generateId("mod"),
        type:      "blog_submission",
        docId:     actualSlug,
        authorUid: caller.uid,
        decision:  status,
        reason:    aiResult.reason,
        scores:    aiResult.scores ?? null,
        createdAt: now,
      });

      return actualSlug;
    });

    return { success: true, data: { slug: finalSlug, approved: aiResult.approved, pending: status === "pending" } };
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
  // Cheap guard: refuse obviously malformed slugs (view-count spam reduction)
  if (!slugOrId || slugOrId.length > 120 || !/^[a-z0-9-]+$/.test(slugOrId)) return;
  try {
    const db = getDb();
    await db
      .update(blogs)
      .set({ viewCount: sql`${blogs.viewCount} + 1` })
      .where(and(eq(blogs.slug, slugOrId), sql`${blogs.deletedAt} IS NULL`));
  } catch (e: unknown) {
    console.error(`[Blog Engine] Analytics pipeline failed for ${slugOrId}:`, e);
  }
}
