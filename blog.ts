"use server";
// app/actions/blog.ts — Blog server actions with Groq AI verification

import { adminDb }     from "@/lib/firebaseAdmin";
import { verifyBlog }  from "@/lib/groq";
import { makeSlug, calcReadTime } from "@/lib/utils";
import type { ActionResult, Blog } from "@/types";
import { z }           from "zod";

const BlogSchema = z.object({
  title:      z.string().min(10, "Title must be at least 10 characters"),
  excerpt:    z.string().min(20, "Excerpt must be at least 20 characters"),
  body:       z.string().min(200, "Article must be at least 200 characters"),
  category:   z.string().min(1, "Category is required"),
  coverImage: z.string().url().optional().or(z.literal("")),
  tags:       z.string().optional(),
  authorUid:  z.string().min(1),
  authorName: z.string().min(1),
  authorEmail: z.string().email(),
  authorPhoto: z.string().optional(),
});

// ── SUBMIT BLOG ───────────────────────────────────────────────────────────────
export async function submitBlog(formData: FormData): Promise<ActionResult<{ slug: string; approved: boolean }>> {
  const raw = {
    title:       formData.get("title")       as string,
    excerpt:     formData.get("excerpt")     as string,
    body:        formData.get("body")        as string,
    category:    formData.get("category")    as string,
    coverImage:  formData.get("coverImage")  as string || "",
    tags:        formData.get("tags")        as string || "",
    authorUid:   formData.get("authorUid")   as string,
    authorName:  formData.get("authorName")  as string,
    authorEmail: formData.get("authorEmail") as string,
    authorPhoto: formData.get("authorPhoto") as string || "",
  };

  const parsed = BlogSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };

  const data = parsed.data;

  // ── Groq AI verification ──
  let aiResult;
  try {
    aiResult = await verifyBlog({
      title:    data.title,
      excerpt:  data.excerpt,
      body:     data.body,
      category: data.category,
    });
  } catch (e) {
    // If AI fails, queue for manual review
    aiResult = {
      approved:        false,
      reason:          "AI verification temporarily unavailable — queued for manual review.",
      improvedExcerpt: data.excerpt,
      seoTitle:        data.title,
      seoKeywords:     [],
      scores:          { seo: 0, aeo: 0, geo: 0, eeat: 0, readability: 0, overall: 0 },
    };
  }

  const slug     = makeSlug(data.title) + "-" + Date.now().toString(36);
  const readTime = calcReadTime(data.body);
  const tags     = data.tags ? data.tags.split(",").map(t => t.trim()).filter(Boolean) : [];
  const now      = new Date().toISOString();

  const blog: Omit<Blog, "id"> = {
    slug,
    title:      data.title,
    seoTitle:   aiResult.seoTitle || data.title,
    excerpt:    aiResult.improvedExcerpt || data.excerpt,
    body:       data.body,
    coverImage: data.coverImage || "",
    category:   data.category as Blog["category"],
    tags,
    authorUid:   data.authorUid,
    authorName:  data.authorName,
    authorEmail: data.authorEmail,
    authorPhoto: data.authorPhoto,
    status:      aiResult.approved ? "published" : "rejected",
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
    const ref = await adminDb.collection("blogs").add(blog);
    // Log moderation
    await adminDb.collection("moderationLogs").add({
      type:      "blog",
      docId:     ref.id,
      decision:  aiResult.approved ? "approved" : "rejected",
      reason:    aiResult.reason,
      scores:    aiResult.scores,
      createdAt: now,
    });
    return { success: true, data: { slug, approved: aiResult.approved } };
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message : "Failed to save blog." };
  }
}

// ── DELETE BLOG ───────────────────────────────────────────────────────────────
export async function deleteBlog(blogId: string, adminEmail: string): Promise<ActionResult> {
  if (adminEmail !== process.env.ADMIN_EMAIL) return { success: false, error: "Unauthorised." };
  try {
    await adminDb.collection("blogs").doc(blogId).delete();
    return { success: true };
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message : "Failed." };
  }
}

// ── INCREMENT VIEWS ───────────────────────────────────────────────────────────
export async function incrementBlogViews(blogId: string): Promise<void> {
  try {
    await adminDb.collection("blogs").doc(blogId).update({
      views: require("firebase-admin/firestore").FieldValue.increment(1),
    });
  } catch {}
}
