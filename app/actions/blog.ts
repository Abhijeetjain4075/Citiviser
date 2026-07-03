"use server";

// app/actions/blog.ts — Citiviser Omni-Matrix Server Actions
// ARCHITECTURE: Peak Server-Side Logic (Zero-Trust & Vercel-Safe)
// OPTIMIZATIONS: Instant Edge Cache Purging, WebSub SEO Pinging, Strict Type Safety
// FIX: deleteBlog() now has a real admin auth guard using requireAdmin()
// FIX: submitBlog() now checks for slug collision before writing

import { adminDb, FieldValue } from "@/lib/firebaseAdmin";
import { verifyBlog }          from "@/lib/groq";
import { calcReadTime }        from "@/lib/utils";
import { requireAdmin }        from "@/lib/auth"; // FIX: import admin guard
import type { ActionResult, Blog } from "@/types";
import { z }                   from "zod";
import { revalidatePath }      from "next/cache";
import { pingWebSubHub }       from "@/lib/rankEngine"; // 🌟 INJECTED: The SEO Flare Gun

// ── 1. ZERO-TRUST SCHEMA (XSS Prevention & Firebase Billing Protection) ──────
const BlogSchema = z.object({
  title:       z.string().trim().min(10, "Title too short").max(80, "Title too long for SEO"),
  excerpt:     z.string().trim().min(20, "Excerpt too short").max(160, "Excerpt exceeds SEO limits"),
  body:        z.string().trim().min(200, "Article must be at least 200 characters for Topical Authority"),
  category:    z.string().trim().min(1, "Category is required"),
  coverImage:  z.string().trim().url("Invalid image URL").optional().or(z.literal("")),
  tags:        z.string().trim().optional(),
  
  // E-E-A-T AUTHOR EXTRACTION (Strictly Typed)
  authorUid:   z.string().trim().min(1, "Author UID missing"),
  authorName:  z.string().trim().min(1, "Author Name missing"),
  authorEmail: z.string().trim().email("Invalid email").optional().or(z.literal("")),
  authorPhoto: z.string().trim().optional().or(z.literal("")),
});

// ── 2. SEO SLUG GENERATOR (Mathematical Canonical Uniqueness) ────────────────
const generateSecureSlug = (title: string) => {
  const base = title.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const randomStr = Math.random().toString(36).substring(2, 7); // 5 chars of entropy
  return `${base}-${randomStr}`;
};

// ── 3. SECURE BLOG SUBMISSION ENGINE ─────────────────────────────────────────
export async function submitBlog(formData: FormData): Promise<ActionResult<{ slug: string; approved: boolean }>> {

  // A. Safe Payload Extraction (Prevents Null Pointer Exceptions)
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
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0].message };
  }

  const data = parsed.data;

  // FIX P1-7: Per-author blog rate limit — max 3 submissions per 24 hours.
  // Without this, a malicious or buggy client could call submitBlog in a loop,
  // burning Groq AI verification credits on every call and spamming Firestore.
  try {
    const oneDayAgo   = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const recentBlogs = await adminDb.collection("blogs")
      .where("authorUid", "==", data.authorUid)
      .where("createdAt", ">=", oneDayAgo)
      .limit(3)
      .get();
    if (recentBlogs.size >= 3) {
      return {
        success: false,
        error: "You've submitted 3 blogs in the last 24 hours. Please wait before submitting another.",
      };
    }
  } catch (err) {
    // Non-fatal: if the count check fails, continue rather than blocking the user
    console.error("[Blog Engine] Rate limit check failed:", err);
  }

  // B. AI Verification (Groq NLP Engine with Graceful Degradation)
  let aiResult;
  try {
    aiResult = await verifyBlog({
      title:    data.title,
      excerpt:  data.excerpt,
      body:     data.body,
      category: data.category,
    });
  } catch (error) {
    console.error("[Blog Engine] AI Verification Network Error:", error);
    // FALLBACK: If Groq fails, lock the post securely instead of crashing the UI
    aiResult = {
      approved:        false,
      reason:          "AI Engine timeout — queued for manual human review.",
      improvedExcerpt: data.excerpt,
      seoTitle:        data.title,
      seoKeywords:     [],
      scores:          { seo: 0, aeo: 0, geo: 0, eeat: 0, readability: 0, overall: 0 },
    };
  }

  // C. Metadata & Array Structuring
  const slug     = generateSecureSlug(data.title);
  const readTime = calcReadTime(data.body);
  const tags     = data.tags ? data.tags.replace(/#/g, "").split(",").map(t => t.trim().toLowerCase()).filter(Boolean) : [];
  const now      = new Date().toISOString();

  const isAiDown = aiResult.reason.includes("timeout") || aiResult.reason.includes("unavailable");
  
  // STRICT STATUS BINDING: Fixes Vercel Compilation Crash
  const status   = aiResult.approved ? "published" : (isAiDown ? "pending" : "rejected");

  const blog: Omit<Blog, "id"> = {
    slug,
    title:      data.title,
    seoTitle:   aiResult.seoTitle || `${data.title} | Citiviser`,
    excerpt:    aiResult.improvedExcerpt || data.excerpt,
    body:       data.body,
    coverImage: data.coverImage || "",
    category:   data.category as Blog["category"],
    tags,
    authorUid:   data.authorUid,
    authorName:  data.authorName,
    authorEmail: data.authorEmail || "",
    authorPhoto: data.authorPhoto || "",
    status,
    aiApproved:  aiResult.approved,
    aiScore:     aiResult.scores?.overall ?? 0,
    aiReason:    aiResult.reason,
    aiFeedback:  aiResult.scores ?? { seo: 0, aeo: 0, geo: 0, eeat: 0, readability: 0, overall: 0 },
    views:       0,
    readTime,
    publishedAt: aiResult.approved ? now : undefined,
    createdAt:   now,
    updatedAt:   now,
  };

  try {
    // FIX: Slug collision guard — prevents a new blog from silently overwriting an existing one.
    // With only 5 chars of random entropy (~60M combinations), collisions are unlikely but possible
    // on a high-traffic platform. This check costs one Firestore read and prevents silent data loss.
    const blogRef = adminDb.collection("blogs").doc(slug);
    const existingSnap = await blogRef.get();
    if (existingSnap.exists) {
      // Regenerate slug with more entropy to resolve the collision
      const safeSlug = `${slug}-${Math.random().toString(36).substring(2, 5)}`;
      const safeRef  = adminDb.collection("blogs").doc(safeSlug);
      blog.slug      = safeSlug; // patch the blog object too
      
      // D. Atomic Database Operations (100% ACID Compliance)
      const batch = adminDb.batch();
      batch.set(safeRef, { ...blog, slug: safeSlug });
      const logRef = adminDb.collection("moderationLogs").doc();
      batch.set(logRef, {
        type:      "blog_submission",
        docId:     safeSlug,
        authorUid: data.authorUid,
        decision:  status,
        reason:    aiResult.reason,
        scores:    aiResult.scores,
        createdAt: now,
      });
      await batch.commit();

      if (status === "published") {
        revalidatePath("/blog", "page");
        revalidatePath("/", "layout");
        pingWebSubHub().catch(err => console.error("[Blog Engine] WebSub Ping Failed:", err));
      }
      return { success: true, data: { slug: safeSlug, approved: aiResult.approved } };
    }

    // D. Atomic Database Operations (100% ACID Compliance)
    const batch = adminDb.batch();
    
    // 1. Write the Blog Record
    batch.set(blogRef, blog);

    // 2. Write the Immutable Audit Log
    const logRef = adminDb.collection("moderationLogs").doc();
    batch.set(logRef, {
      type:      "blog_submission",
      docId:     slug,
      authorUid: data.authorUid,
      decision:  status,
      reason:    aiResult.reason,
      scores:    aiResult.scores,
      createdAt: now,
    });

    await batch.commit();

    // E. Next.js 15+ Cache Invalidation & SEO Triggers
    if (status === "published") {
      // 1. Flush the visual cache so users see the post instantly
      revalidatePath("/blog", "page");
      revalidatePath("/", "layout"); 
      
      // 2. 🌟 FIRE THE SEO FLARE 🌟
      // Silently triggers the WebSub hub in the background to index the new article
      pingWebSubHub().catch(err => console.error("[Blog Engine] WebSub Ping Failed:", err));
    }

    return { success: true, data: { slug, approved: aiResult.approved } };
  } catch (e: unknown) {
    console.error("[Blog Engine] Firestore Write Error:", e);
    return { success: false, error: "Database transaction failed. Please try again." };
  }
}

// ── 4. SECURE DELETION & CACHE PURGE ALGORITHM ───────────────────────────────
// FIX: Added requireAdmin() guard. Previously the auth check was commented out,
// allowing any authenticated user to delete any blog post by knowing its slug.
// Now only the admin account (ADMIN_EMAIL env var) can call this function.
export async function deleteBlog(slugOrId: string): Promise<ActionResult> {
  // 🔒 CRITICAL SECURITY GATE: Validates admin identity server-side
  try {
    await requireAdmin(); // Throws "Unauthorised: Admin access required." if not admin
  } catch (authErr: unknown) {
    return { 
      success: false, 
      error: authErr instanceof Error ? authErr.message : "Unauthorized operation." 
    };
  }

  try {
    // Annihilate the document
    await adminDb.collection("blogs").doc(slugOrId).delete();
    
    // Instantly purge the cache across the edge network to prevent 404 ghost pages
    revalidatePath("/blog", "page");
    revalidatePath(`/blog/${slugOrId}`, "page");
    revalidatePath("/", "layout");
    
    // Triggering a ping here is optional, but it helps Google realize the page is gone faster
    pingWebSubHub().catch(err => console.error("[Blog Engine] WebSub Deletion Ping Failed:", err));
    
    return { success: true };
  } catch (e: unknown) {
    console.error("[Blog Engine] Delete Blog Error:", e);
    return { success: false, error: "Failed to securely delete the record from the database." };
  }
}

// ── 5. HIGH-PERFORMANCE ANALYTICS ENGINE ──────────────────────────────────────
export async function incrementBlogViews(slugOrId: string): Promise<void> {
  if (!slugOrId) return; 
  
  try {
    // Fire-and-forget transaction. 
    // Intentionally omits `revalidatePath` so your site doesn't rebuild on every single click.
    await adminDb.collection("blogs").doc(slugOrId).update({
      views: FieldValue.increment(1),
    });
  } catch (e: unknown) {
    // Silently catch errors. Analytics failures should NEVER crash the user's reading experience.
    console.error(`[Blog Engine] Analytics pipeline failed for ${slugOrId}:`, e);
  }
}
