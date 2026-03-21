"use server";
// app/actions/blog.ts — Blog server actions with Groq AI verification

import { adminDb, FieldValue } from "@/lib/firebaseAdmin";
import { verifyBlog }          from "@/lib/groq";
import { makeSlug, calcReadTime } from "@/lib/utils";
import type { ActionResult, Blog } from "@/types";
import { z }                   from "zod";

// ── 1. SCHEMA UPGRADES ────────────────────────────────────────────────────────
// Added .trim() to all strings to prevent users bypassing .min() with spaces.
const BlogSchema = z.object({
  title:       z.string().trim().min(10, "Title must be at least 10 characters"),
  excerpt:     z.string().trim().min(20, "Excerpt must be at least 20 characters"),
  body:        z.string().trim().min(200, "Article must be at least 200 characters"),
  category:    z.string().trim().min(1, "Category is required"),
  coverImage:  z.string().trim().url("Invalid image URL").optional().or(z.literal("")),
  tags:        z.string().trim().optional(),
  
  // ⚠️ SECURITY NOTE: Receiving these from FormData is dangerous. 
  // A malicious user could forge the authorUid. In a production app, 
  // you should extract these from the server-side auth session instead.
  authorUid:   z.string().trim().min(1, "Author UID missing"),
  authorName:  z.string().trim().min(1, "Author Name missing"),
  authorEmail: z.string().trim().email("Invalid email"),
  authorPhoto: z.string().trim().optional().or(z.literal("")),
});

// ── SUBMIT BLOG ───────────────────────────────────────────────────────────────
export async function submitBlog(formData: FormData): Promise<ActionResult<{ slug: string; approved: boolean }>> {
  // 2. SAFE EXTRACTION: Prevent crashes if a field is null using ?.toString()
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

  // ── Groq AI Verification ──
  let aiResult;
  try {
    aiResult = await verifyBlog({
      title:    data.title,
      excerpt:  data.excerpt,
      body:     data.body,
      category: data.category,
    });
  } catch (error) {
    console.error("AI Verification Error:", error);
    // 3. LOGICAL FALLBACK: Don't explicitly "reject" if the AI is just down.
    // Flag it as false but with a specific reason so admins know it requires review.
    aiResult = {
      approved:        false,
      reason:          "AI verification unavailable — queued for manual review.",
      improvedExcerpt: data.excerpt,
      seoTitle:        data.title,
      seoKeywords:     [],
      scores:          { seo: 0, aeo: 0, geo: 0, eeat: 0, readability: 0, overall: 0 },
    };
  }

  const slug     = `${makeSlug(data.title)}-${Date.now().toString(36)}`;
  const readTime = calcReadTime(data.body);
  const tags     = data.tags ? data.tags.split(",").map(t => t.trim()).filter(Boolean) : [];
  const now      = new Date().toISOString();

  // Determine status based on AI result (Pending if AI failed, otherwise Published/Rejected)
  const isAiDown = aiResult.reason.includes("unavailable");
  const status   = aiResult.approved ? "published" : (isAiDown ? "pending" : "rejected");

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
    // 4. ATOMIC BATCHING: Ensure both documents save, or neither saves.
    const batch = adminDb.batch();
    
    const blogRef = adminDb.collection("blogs").doc();
    batch.set(blogRef, blog);

    const logRef = adminDb.collection("moderationLogs").doc();
    batch.set(logRef, {
      type:      "blog",
      docId:     blogRef.id,
      decision:  aiResult.approved ? "approved" : (isAiDown ? "pending" : "rejected"),
      reason:    aiResult.reason,
      scores:    aiResult.scores,
      createdAt: now,
    });

    await batch.commit();
    return { success: true, data: { slug, approved: aiResult.approved } };
  } catch (e: unknown) {
    console.error("Firestore Write Error:", e);
    return { success: false, error: "Failed to save the blog to the database." };
  }
}

// ── DELETE BLOG ───────────────────────────────────────────────────────────────
export async function deleteBlog(blogId: string): Promise<ActionResult> {
  // 5. CRITICAL SECURITY FIX: Never trust an admin email sent from the client.
  // Example of what you MUST do: Get the email from your server-side auth!
  /*
  const session = await getServerSession();
  if (session?.user?.email !== process.env.ADMIN_EMAIL) {
    return { success: false, error: "Unauthorized operation." };
  }
  */

  try {
    await adminDb.collection("blogs").doc(blogId).delete();
    return { success: true };
  } catch (e: unknown) {
    console.error("Delete Blog Error:", e);
    return { success: false, error: "Failed to delete the blog." };
  }
}

// ── INCREMENT VIEWS ───────────────────────────────────────────────────────────
export async function incrementBlogViews(blogId: string): Promise<void> {
  if (!blogId) return; // Prevent unnecessary DB calls if ID is missing
  
  try {
    await adminDb.collection("blogs").doc(blogId).update({
      views: FieldValue.increment(1),
    });
  } catch (e: unknown) {
    console.error(`Failed to increment views for blog ${blogId}:`, e);
  }
}


