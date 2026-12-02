// app/api/cron/auto-blog/route.ts
//
// Auto-blog cron: generates an SEO-optimized blog post via Groq,
// runs it through the AI content verifier, and persists it to
// Postgres via Drizzle (was: Firestore, no longer used).
//
// Status flow:
//   approved → "published"  (live on /blog)
//   rejected → "pending"    (manual review queue)

import { NextResponse } from "next/server";
import Groq from "groq-sdk";
import { verifyBlog } from "@/lib/groq";
import { createBlog } from "@/db/repo/blogs";
import * as RankEngine from "@/lib/rankEngine";
import { checkCronAuth } from "@/lib/cronAuth";
import { toActionError } from "@/lib/actionErrors";
import { z } from "zod";
import type { BlogCategory } from "@/types";

const BLOG_CATEGORIES: readonly string[] = [
  "Venue Guide", "Wedding Tips", "Corporate Events", "Travel & Stays",
  "Host Guide", "Platform Updates", "City Spotlights",
];

/** Shape the generator is prompted to return; validated before persistence. */
const GeneratedDraftSchema = z.object({
  title:        z.string().min(1).max(200),
  excerpt:      z.string().min(1).max(400),
  body:         z.string().min(1),
  category:     z.string(),
  seoKeywords:  z.array(z.string().max(80)).max(30).optional(),
  imagePrompt:  z.string().max(300).optional(),
  imageAltText: z.string().max(300).optional(),
  authorName:   z.string().max(120).optional(),
  authorBio:    z.string().max(300).optional(),
});
type GeneratedDraft = z.infer<typeof GeneratedDraftSchema>;

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  // ── 1. CRON SECURITY (fail-closed, constant-time comparison) ──
  const cronAuth = checkCronAuth(request);
  if (!cronAuth.ok) {
    return NextResponse.json({ error: cronAuth.error }, { status: cronAuth.status });
  }

  if (!process.env.GROQ_API_KEY) {
    return NextResponse.json({ error: "Missing GROQ_API_KEY environment variable." }, { status: 500 });
  }

  const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

  // ── 2. TEMPORAL SEO CONTEXT ──
  const currentMonth = new Date().getMonth();
  const season = (currentMonth > 2 && currentMonth < 6) ? "Summer"
                : (currentMonth > 5 && currentMonth < 9) ? "Monsoon"
                : "Winter/Wedding Season";

  const cityPool = [...RankEngine.TARGET_CITIES, "Jaipur", "Lucknow", "Indore", "Chandigarh", "Varanasi", "Bhopal"];
  const targetCity     = cityPool[Math.floor(Math.random() * cityPool.length)];
  const targetCategory = RankEngine.VENUE_CATEGORIES_SEO[Math.floor(Math.random() * RankEngine.VENUE_CATEGORIES_SEO.length)];
  const seoLinks       = RankEngine.getSpiderwebLinks(targetCity, targetCategory);
  const primaryLink    = seoLinks[0];

  // ── 3. RECURSIVE QUALITY LOOP ──
  let attempts = 0;
  let verifiedBlogData: GeneratedDraft | null = null;
  const maxAttempts = 3;
  const loopStartTime = Date.now();
  const SAFETY_MARGIN_MS = 45_000;

  console.log(`🚀 Initiating Peak Blog Generation for ${targetCategory} in ${targetCity}...`);

  while (attempts < maxAttempts && !verifiedBlogData) {
    if (Date.now() - loopStartTime > SAFETY_MARGIN_MS) {
      console.warn(`⏱️ Approaching maxDuration limit after ${attempts} attempts — exiting.`);
      break;
    }
    attempts++;
    console.log(`Attempt ${attempts}/${maxAttempts}...`);

    try {
      const generatorCompletion = await groq.chat.completions.create({
        model: "llama-3.3-70b-versatile",
        response_format: { type: "json_object" },
        temperature: 0.5,
        max_tokens: 5000,
        messages: [
          {
            role: "system",
            content: `You are Citiviser's Lead SEO Architect. Output STRICTLY valid JSON. Use single quotes (') inside Markdown.

            BRAND MANDATES (CRITICAL):
            - Citiviser operates on a strict Zero-Commission model.
            - If payment is relevant, explain that a guest may pay the host directly by UPI after receiving and accepting a quote. Citiviser does not process, hold, or secure funds. Do not say a payment reserves a date before the host confirms it.
            - No venue/property facts, rates, availability, amenities, safety claims, contacts, or local conditions have been supplied for this article. Do not invent or present them as verified. Make clear when readers must check with a host or an official source.

            RULES FOR #1 RANKING (NO SPAM):
            1. The body MUST be over 1,200 words of high-value, highly specific, non-fluff content.
            2. Mention local places only when you can do so accurately without inventing a venue-specific fact; otherwise keep guidance general and say what readers should verify.
            3. You MUST seamlessly integrate this exact Markdown hyperlink into the text naturally: [${primaryLink.label}](${primaryLink.href})
            4. End the article with a '## Frequently Asked Questions' section containing exactly 3 highly technical Q&As.`
          },
          {
            role: "user",
            content: `Write the definitive, professional guide for ${targetCategory} in ${targetCity} during the ${season}.

            Return JSON EXACTLY like this:
            {
              "title": "Headline under 60 chars",
              "slug": "url-friendly-slug",
              "excerpt": "Meta description under 155 chars.",
              "body": "The full 1200+ word formatted Markdown article.",
              "category": "${targetCategory}",
              "seoKeywords": ["keyword1", "keyword2", "keyword3", "keyword4", "keyword5"],
              "imagePrompt": "5-word visual description of a luxury event space",
              "imageAltText": "15-word descriptive alt text",
              "authorName": "Citiviser Editorial",
              "authorBio": "Local Event Specialist in ${targetCity}"
            }`
          }
        ]
      });

      const rawResponse = generatorCompletion.choices[0]?.message?.content || "{}";
      const sanitizedResponse = rawResponse.replace(/```json\n?|\n?```/g, "").trim();
      const parsedDraft = GeneratedDraftSchema.safeParse(JSON.parse(sanitizedResponse));
      if (!parsedDraft.success) {
        console.warn(`❌ Generator returned a draft with the wrong shape: ${parsedDraft.error.issues.map((i) => i.path.join(".")).join(", ")}`);
        continue;
      }
      const parsedData = parsedDraft.data;

      let score = 100;
      const feedback: string[] = [];
      if (parsedData.body.length < 4000) { score -= 40; feedback.push("Content too short."); }
      if (!parsedData.body.includes("## Frequently Asked Questions")) { score -= 30; feedback.push("Missing exact FAQ heading."); }
      if (!parsedData.body.includes(primaryLink.href)) { score -= 30; feedback.push("Missing mandatory Spiderweb SEO link."); }

      if (score >= 90) {
        verifiedBlogData = parsedData;
        console.log(`✅ Passed Internal Verification with score: ${score}`);
      } else {
        console.warn(`❌ Failed Internal Verification (Score: ${score}). Issues: ${feedback.join(", ")}`);
      }
    } catch (err: unknown) {
      console.error(`Generator Error on Attempt ${attempts}:`, err);
    }
  }

  if (!verifiedBlogData) {
    return NextResponse.json({ error: "Failed to generate a complete draft after 3 attempts. No article was published." }, { status: 500 });
  }

  // Topicality gate: venue-vertical only (a prior run published an off-topic
  // utilities advisory). Title+body must mention the venue world.
  const topicalHay = `${verifiedBlogData.title || ""} ${verifiedBlogData.body || ""}`.toLowerCase();
  const topicalTerms = ["venue", "banquet", "farmhouse", "wedding", "event", "resort", "marriage", "rooftop", "conference", "homestay", "lawn", "hotel"];
  if (!topicalTerms.some((term) => topicalHay.includes(term))) {
    console.warn("[auto-blog] off-vertical output rejected to protect topical authority.");
    return NextResponse.json({ error: "Generated copy failed the venue-topicality gate. Aborting to protect SEO." }, { status: 500 });
  }

  // ── 4. AI CONTENT VERIFICATION GATE ──
  let aiVerification: { approved: boolean; reason: string } = { approved: false, reason: "AI review did not run; draft requires human review." };
  try {
    console.log("🔍 Running AI content verification pass...");
    aiVerification = await verifyBlog({
      title:    verifiedBlogData.title,
      excerpt:  verifiedBlogData.excerpt,
      body:     verifiedBlogData.body,
      category: verifiedBlogData.category || targetCategory,
    });
    console.log(`🔍 AI Verifier result: ${aiVerification.approved ? "✅ APPROVED" : "❌ REJECTED"} — ${aiVerification.reason}`);
  } catch (verifyErr: unknown) {
    console.warn("⚠️ verifyBlog() threw — defaulting post to pending for manual review:", verifyErr);
    aiVerification = { approved: false, reason: "Verifier timeout — queued for manual review." };
  }

  // Never auto-publish generated copy. Queue for a human. Live blogs should be worth reading.
  const finalStatus       = "pending";

  // ── 5. VISUAL SEO & IMAGE GENERATION ──
  const safePrompt        = (verifiedBlogData.imagePrompt ?? "elegant event venue").replace(/[^a-zA-Z0-9 ]/g, "").trim().split(" ").slice(0, 6).join(" ");
  const visualAesthetic   = "luxury architectural interior photography, elegant Indian event space, cinematic lighting, NO TEXT, NO PEOPLE";
  const encodedPrompt     = encodeURIComponent(`${safePrompt}, ${visualAesthetic}`);
  const seed              = Math.floor(Math.random() * 100000);
  const dynamicCoverImage = `https://gen.pollinations.ai/image/${encodedPrompt}?width=1200&height=630&model=flux&seed=${seed}`;

  // ── 6. ATOMIC DATABASE PUBLISH (Postgres via Drizzle) ──

  try {
    const id = await createBlog({
      title:           verifiedBlogData.title,
      excerpt:         verifiedBlogData.excerpt,
      body:            verifiedBlogData.body,
      coverImage:      dynamicCoverImage,
      category:        BLOG_CATEGORIES.includes(verifiedBlogData.category)
                          ? (verifiedBlogData.category as BlogCategory) : "Venue Guide",
      status:          finalStatus,
      authorName:      verifiedBlogData.authorName || "Citiviser Editorial",
      authorUid:       "system:auto-blog",
      aiGenerated:     true,
      aiModel:         "llama-3.3-70b-versatile",
      seoTitle:        `${verifiedBlogData.title} | Citiviser`,
      seoDescription:  verifiedBlogData.excerpt,
      seoKeywords:     verifiedBlogData.seoKeywords || [],
    });

    // Never auto-publish. Queue only. No edge purge of /blog.
    return NextResponse.json({
      success:          true,
      message:          "Blog generated and queued for manual review. Not published.",
      id,
      status:           finalStatus,
      aiVerified:       aiVerification.approved,
      aiReason:         aiVerification.reason,
      city:             targetCity,
      attemptsRequired: attempts,
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { error: toActionError(error, "Publishing phase failed.", "cron.autoBlog") },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
