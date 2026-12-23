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
import { eq, and, sql } from "drizzle-orm";
import { dbAtomic, getDb } from "@/db/client";
import { blogs, moderationLogs } from "@/db/schema";
import { generateId } from "@/lib/id";
import { verifyBlog } from "@/lib/groq";
import { calcReadTime } from "@/lib/utils";
import { requireAuth } from "@/lib/auth";
import { authorizeAdmin } from "@/lib/adminAuthorization";
import { auditMandatory } from "@/lib/audit";
import { checkRateLimit } from "@/db/repo/rateLimit";
import { sanitizeUserHtml } from "@/lib/sanitizeServer";
import { pingWebSubHub } from "@/lib/rankEngine";
import { headers } from "next/headers";
import type { ActionResult, BlogAIResult, BlogCategory } from "@/types";
import { z } from "zod";
import { toActionError } from "@/lib/actionErrors";

const BlogSchema = z.object({
  title:       z.string().trim().min(10, "Title too short").max(80, "Title too long for SEO"),
  excerpt:     z.string().trim().min(20, "Excerpt too short").max(160, "Excerpt exceeds SEO limits"),
  body:        z.string().trim().min(200, "Article must be at least 200 characters for Topical Authority").max(30_000),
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

export async function submitBlog(formData: FormData): Promise<ActionResult<{ slug: string; approved: boolean; pending: boolean }>> {
  // ── 1. Authenticated authors only (was: fully public + spoofable author) ──
  let caller;
  try {
    caller = await requireAuth();
  } catch (err: unknown) {
    return { success: false, error: toActionError(err, "Please sign in to submit an article.", "blog.submit") };
  }

  // Parse and validate the body before consuming quotas or invoking an AI provider.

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

  // Enforce atomic, distributed submission quotas. A preflight COUNT(*) is
  // not race-safe across serverless instances and cannot replace this bucket.
  const requestHeaders = await headers();
  const clientIp = (
    requestHeaders.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
    requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    requestHeaders.get("x-real-ip") ||
    "unknown"
  ).slice(0, 45);
  const [authorSubmissionLimit, ipSubmissionLimit] = await Promise.all([
    checkRateLimit({
      key: `blog:author:${caller.uid}`,
      max: 3,
      windowMs: 24 * 60 * 60 * 1000,
      failClosed: true,
    }),
    checkRateLimit({
      key: `blog:ip:${clientIp}`,
      max: 6,
      windowMs: 24 * 60 * 60 * 1000,
      failClosed: true,
    }),
  ]);
  if (authorSubmissionLimit.backendUnavailable || ipSubmissionLimit.backendUnavailable) {
    return { success: false, error: "Article submission protection is temporarily unavailable. Please retry shortly." };
  }
  if (!authorSubmissionLimit.allowed) {
    return { success: false, error: "You've submitted 3 articles in the last 24 hours. Please wait before submitting another." };
  }
  if (!ipSubmissionLimit.allowed) {
    return { success: false, error: "Too many submissions from this network today. Please try again tomorrow." };
  }

  // ── 4. SECURITY: sanitize user HTML server-side BEFORE storage ──
  const safeBody = sanitizeUserHtml(data.body);

  // Share the exact AI verification quotas with POST /api/verify-blog. If
  // protection is unavailable or quota is exhausted, skip the model call and
  // keep the submission pending for manual review.
  const [aiAccountLimit, aiIpLimit] = await Promise.all([
    checkRateLimit({
      key: `verify-blog:user:${caller.uid}`,
      max: 5,
      windowMs: 60 * 60 * 1000,
      failClosed: true,
    }),
    checkRateLimit({
      key: `verify-blog:ip:${clientIp}`,
      max: 10,
      windowMs: 60 * 60 * 1000,
      failClosed: true,
    }),
  ]);

  let aiResult: BlogAIResult;
  if (aiAccountLimit.backendUnavailable || aiIpLimit.backendUnavailable) {
    aiResult = {
      approved: false,
      reason: "AI review protection unavailable; queued for manual human review.",
      improvedExcerpt: data.excerpt,
      seoTitle: data.title,
      seoKeywords: [],
      scores: { seo: 0, aeo: 0, geo: 0, eeat: 0, readability: 0, overall: 0 },
    };
  } else if (!aiAccountLimit.allowed || !aiIpLimit.allowed) {
    aiResult = {
      approved: false,
      reason: "AI review quota reached; queued for manual human review.",
      improvedExcerpt: data.excerpt,
      seoTitle: data.title,
      seoKeywords: [],
      scores: { seo: 0, aeo: 0, geo: 0, eeat: 0, readability: 0, overall: 0 },
    };
  } else {
    try {
      aiResult = await verifyBlog({
        title: data.title, excerpt: data.excerpt, body: safeBody, category: data.category,
      });
    } catch (error: unknown) {
      console.error("[Blog Engine] AI Verification failed:", error instanceof Error ? error.name : "UnknownError");
      aiResult = {
        approved: false,
        reason: "AI Engine unavailable — queued for manual human review.",
        improvedExcerpt: data.excerpt,
        seoTitle: data.title,
        seoKeywords: [],
        scores: { seo: 0, aeo: 0, geo: 0, eeat: 0, readability: 0, overall: 0 },
      };
    }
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
        category:    data.category as BlogCategory,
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
  let admin;
  try {
    // High-risk: removes a published article from every public surface.
    admin = (await authorizeAdmin({ risk: "high" })).caller;
  } catch (authErr: unknown) {
    return {
      success: false,
      error: toActionError(authErr, "Unauthorized operation.", "blog.delete"),
    };
  }

  const auditBase = {
    actor: { uid: admin.uid, email: admin.email ?? undefined },
    target: { type: "blog" as const, id: slugOrId },
  };
  // Mandatory intent record: an unlogged takedown must never start.
  try {
    await auditMandatory({ ...auditBase, action: "blog.admin.takedown.requested", metadata: { outcome: "requested" } });
  } catch {
    return { success: false, error: "The takedown could not be recorded. No change was made." };
  }

  try {
    const db = getDb();
    await db
      .update(blogs)
      .set({ deletedAt: new Date(), status: "rejected" })
      .where(eq(blogs.slug, slugOrId));

    try {
      await auditMandatory({ ...auditBase, action: "blog.admin.takedown", metadata: { outcome: "applied" } });
    } catch {
      console.error("[Blog Engine] post-takedown audit failed.", { slugOrId });
    }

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

// Public, unauthenticated analytics counter. Server actions are POST-invokable
// by anyone, so this endpoint needs its own abuse budget: without it a single
// script could inflate any article's view count without limit. Only published,
// non-deleted rows are counted — drafts stay at zero.
export async function incrementBlogViews(slugOrId: string): Promise<void> {
  // Cheap guard: refuse obviously malformed slugs (view-count spam reduction).
  if (!slugOrId || slugOrId.length > 120 || !/^[a-z0-9-]+$/.test(slugOrId)) return;
  try {
    const requestHeaders = await headers();
    const clientIp = (
      requestHeaders.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
      requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      requestHeaders.get("x-real-ip") ||
      "unknown"
    ).slice(0, 45);
    // 240 views/hour per IP is far above real reading traffic and far below
    // anything that could move a metric. Fail-open on a limiter outage: a view
    // counter must never break page rendering.
    const rl = await checkRateLimit({
      key: `blog-view:ip:${clientIp}`,
      max: 240,
      windowMs: 60 * 60 * 1000,
    });
    if (!rl.allowed) return;

    const db = getDb();
    await db
      .update(blogs)
      .set({ viewCount: sql`${blogs.viewCount} + 1` })
      .where(and(
        eq(blogs.slug, slugOrId),
        eq(blogs.status, "published"),
        sql`${blogs.deletedAt} IS NULL`,
      ));
  } catch (e: unknown) {
    console.error(`[Blog Engine] Analytics pipeline failed for ${slugOrId}:`, e instanceof Error ? e.name : typeof e);
  }
}
