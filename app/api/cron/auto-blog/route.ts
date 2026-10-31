// app/api/cron/auto-blog/route.ts
//
// Auto-blog cron: generates an SEO-optimized blog post via Groq,
// runs it through the AI content verifier, and persists it to
// Postgres via Drizzle (was: Firestore, no longer used).
//
// Publication policy:
//   generated draft -> "pending" (manual review queue)
//   only a separate authenticated human moderation action may publish.

import { NextResponse } from "next/server";
import Groq from "groq-sdk";
import { verifyBlog } from "@/lib/groq";
import { mapVenueTopicToBlogCategory, parseAutoBlogDraft } from "@/lib/aiOutput";
import { checkRateLimit } from "@/db/repo/rateLimit";
import { createBlog } from "@/db/repo/blogs";
import * as RankEngine from "@/lib/rankEngine";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  // ── 1. CRON SECURITY (fail-closed before comparison) ──
  if (!process.env.CRON_SECRET) {
    return NextResponse.json({ error: "CRON_SECRET not configured." }, { status: 500 });
  }
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized. Invalid Cron Secret." }, {
      status: 401,
      headers: { "Cache-Control": "no-store" },
    });
  }

  if (!process.env.GROQ_API_KEY) {
    return NextResponse.json({ error: "Missing GROQ_API_KEY environment variable." }, { status: 500 });
  }

  // This endpoint is intentionally unscheduled. Even with a leaked/abused
  // cron token, only one generation attempt may consume AI budget per day.
  let generationLimit;
  try {
    generationLimit = await checkRateLimit({
      key: "auto-blog:global",
      max: 1,
      windowMs: 24 * 60 * 60 * 1000,
      failClosed: true,
    });
  } catch {
    return NextResponse.json({ error: "Editorial generation is temporarily unavailable." }, {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }
  if (!generationLimit.allowed) {
    const unavailable = generationLimit.backendUnavailable === true;
    return NextResponse.json({
      error: unavailable
        ? "Editorial generation is temporarily unavailable."
        : "The daily editorial generation limit has been reached.",
    }, {
      status: unavailable ? 503 : 429,
      headers: {
        "Cache-Control": "no-store",
        "Retry-After": String(Math.max(1, Math.ceil((generationLimit.resetAt - Date.now()) / 1000))),
      },
    });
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
  const targetBlogCategory = mapVenueTopicToBlogCategory(targetCategory);
  const seoLinks       = RankEngine.getSpiderwebLinks(targetCity, targetCategory);
  const primaryLink    = seoLinks[0];

  // ── 3. RECURSIVE QUALITY LOOP ──
  let attempts = 0;
  let verifiedBlogData: any = null;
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
            - Never claim that Citiviser has verified inventory, venues, property ownership, host identity, physical safety, fraud risk, bank transfers, or payment security. Never say "verified inventory", "AI-verified", "fraud protection", or "secure UPI".
            - If a payment is relevant, describe it only as a direct guest-to-host UPI transfer after the guest accepts a quote. Explicitly state that Citiviser does not process or hold the funds; the host must confirm receipt and booking status, and a UTR/reference is not proof of payment.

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
              "category": "${targetBlogCategory}",
              "seoKeywords": ["keyword1", "keyword2", "keyword3", "keyword4", "keyword5"],
              "imagePrompt": "5-word visual description of a luxury event space",
              "imageAltText": "descriptive image alt text"
            }`
          }
        ]
      });

      const rawResponse = generatorCompletion.choices[0]?.message?.content || "{}";
      const sanitizedResponse = rawResponse.replace(/```json\n?|\n?```/g, "").trim();
      const parsedData = parseAutoBlogDraft(JSON.parse(sanitizedResponse));

      let score = 100;
      const feedback: string[] = [];
      if (!parsedData.body || parsedData.body.length < 4000) { score -= 40; feedback.push("Content too short."); }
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
      category: verifiedBlogData.category,
    });
    console.log(`🔍 AI Verifier result: ${aiVerification.approved ? "✅ APPROVED" : "❌ REJECTED"} — ${aiVerification.reason}`);
  } catch (verifyErr: any) {
    console.warn("⚠️ verifyBlog() threw — defaulting post to pending for manual review:", verifyErr);
    aiVerification = { approved: false, reason: "Verifier timeout — queued for manual review." };
  }

  // Never auto-publish generated copy. Queue for a human. Live blogs should be worth reading.
  const finalStatus       = "pending";

  // ── 5. VISUAL SEO & IMAGE GENERATION ──
  const safePrompt        = verifiedBlogData.imagePrompt.replace(/[^a-zA-Z0-9 ]/g, "").trim().split(" ").slice(0, 6).join(" ");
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
      category:        verifiedBlogData.category,
      status:          finalStatus,
      authorName:      "Citiviser Editorial",
      // System drafts have no human Auth identity. Keep this NULL so the
      // relational FK remains valid; the byline is a display label only.
      authorUid:       null,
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
  } catch (error: any) {
    console.error("Critical Publishing Phase Failure:", error);
    return NextResponse.json({ error: "Publishing phase failed. The editorial draft was not confirmed as saved." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
