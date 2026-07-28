// app/api/cron/auto-blog/route.ts
// FIX: Generated blog posts now run through verifyBlog() (the Groq AI verifier)
//      before being published. Previously, posts were published immediately with
//      status: "published" after only an internal length/link check — bypassing
//      the same content moderation that user-submitted blogs go through.
//      Now: approved → "published", not approved → "pending" (manual review queue).
import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import Groq from "groq-sdk";
import { revalidatePath } from "next/cache";
import { verifyBlog } from "@/lib/groq"; // FIX: import the AI content verifier

// 🌟 WILDCARD IMPORT: Pulling the entire RankEngine ecosystem dynamically
import * as RankEngine from "@/lib/rankEngine";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // Allows the recursive loop to retry on failure

const calculateReadTime = (text: string): number => Math.max(1, Math.ceil(text.trim().split(/\s+/).length / 200));

export async function GET(request: Request) {
  // ── 1. VERCEL CRON SECURITY SHIELD ──
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized. Invalid Cron Secret." }, { status: 401 });
  }
  
  if (!process.env.GROQ_API_KEY) {
    return NextResponse.json({ error: "Missing GROQ_API_KEY environment variable." }, { status: 500 });
  }

  const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
  
  // Temporal SEO Context
  const currentMonth = new Date().getMonth();
  const season = (currentMonth > 2 && currentMonth < 6) ? "Summer" : (currentMonth > 5 && currentMonth < 9) ? "Monsoon" : "Winter/Wedding Season";

  // 🌟 DYNAMIC RANK ENGINE INTEGRATION
  const targetCity     = RankEngine.TARGET_CITIES[Math.floor(Math.random() * RankEngine.TARGET_CITIES.length)];
  const targetCategory = RankEngine.VENUE_CATEGORIES_SEO[Math.floor(Math.random() * RankEngine.VENUE_CATEGORIES_SEO.length)];
  
  const seoLinks   = RankEngine.getSpiderwebLinks(targetCity, targetCategory);
  const primaryLink = seoLinks[0]; 

  // ── 2. THE RECURSIVE QUALITY LOOP ──
  let attempts = 0;
  let verifiedBlogData = null;
  const maxAttempts = 3;
  // FIX P2-9: 3 attempts × (~15s generation + ~10s verification) can exceed
  // maxDuration=60, causing Vercel to kill the function mid-write. A partial
  // Firestore write (body written, slug not revalidated) could be left behind
  // with no cleanup. This wall-clock check exits the loop gracefully with
  // whatever succeeded so far, rather than letting Vercel's hard kill interrupt
  // an in-flight Firestore transaction.
  const loopStartTime = Date.now();
  const SAFETY_MARGIN_MS = 45_000; // Exit before 45s to leave time for the final write

  console.log(`🚀 Initiating Peak Blog Generation for ${targetCategory} in ${targetCity}...`);

  while (attempts < maxAttempts && !verifiedBlogData) {
    if (Date.now() - loopStartTime > SAFETY_MARGIN_MS) {
      console.warn(`⏱️ Approaching maxDuration limit after ${attempts} attempts — exiting loop gracefully.`);
      break;
    }
    attempts++;
    console.log(`Attempt ${attempts}/${maxAttempts}...`);

    try {
      // A. THE MASTER ARCHITECT PHASE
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
            - All bookings require a secure, direct 20% UPI advance payment. NEVER mention credit cards, Razorpay, or other gateways. Only UPI.
            
            RULES FOR #1 RANKING (NO SPAM):
            1. The body MUST be over 1,200 words of high-value, highly specific, non-fluff content.
            2. Mention exactly 3 real neighborhoods, roads, or landmarks in ${targetCity}.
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

      // B. SANITIZATION PHASE 
      const rawResponse      = generatorCompletion.choices[0]?.message?.content || "{}";
      const sanitizedResponse = rawResponse.replace(/```json\n?|\n?```/g, "").trim();
      const parsedData        = JSON.parse(sanitizedResponse);

      // C. STRICT INTERNAL VERIFICATION PHASE (Length + Link structure check)
      let score    = 100;
      const feedback: string[] = [];

      if (!parsedData.body || parsedData.body.length < 4000) { 
        score -= 40;
        feedback.push("Content too short.");
      }
      if (!parsedData.body.includes("## Frequently Asked Questions")) {
        score -= 30;
        feedback.push("Missing exact FAQ heading.");
      }
      if (!parsedData.body.includes(primaryLink.href)) { 
        score -= 30;
        feedback.push("Missing mandatory Spiderweb SEO link.");
      }

      if (score >= 90) {
        verifiedBlogData = parsedData;
        console.log(`✅ Passed Internal Verification with score: ${score}`);
      } else {
        console.warn(`❌ Failed Internal Verification (Score: ${score}). Issues: ${feedback.join(", ")}`);
      }

    } catch (err: any) {
      console.error(`Generator Error on Attempt ${attempts}:`, err);
    }
  }

  if (!verifiedBlogData) {
    return NextResponse.json({ error: "Failed to generate a verified, peak-quality blog after 3 attempts. Aborting to protect SEO." }, { status: 500 });
  }

  // ── 2b. AI CONTENT VERIFICATION GATE ────────────────────────────────────────
  // FIX: Run the generated post through the same verifyBlog() AI auditor that
  // user-submitted posts go through. This prevents low-quality, off-topic, or
  // brand-inconsistent content from being auto-published to the live site.
  // Approved posts → "published". Rejected posts → "pending" (manual review).
  let aiVerification: { approved: boolean; reason: string } = { approved: true, reason: "Fallback: skipped" };
  try {
    console.log("🔍 Running AI content verification pass...");
    aiVerification = await verifyBlog({
      title:    verifiedBlogData.title,
      excerpt:  verifiedBlogData.excerpt,
      body:     verifiedBlogData.body,
      category: verifiedBlogData.category || targetCategory,
    });
    console.log(`🔍 AI Verifier result: ${aiVerification.approved ? "✅ APPROVED" : "❌ REJECTED"} — ${aiVerification.reason}`);
  } catch (verifyErr: any) {
    // If the verifier itself fails (network/timeout), default to pending for safety
    console.warn("⚠️ verifyBlog() threw — defaulting post to pending for manual review:", verifyErr);
    aiVerification = { approved: false, reason: "Verifier timeout — queued for manual review." };
  }

  // Determine final publish status based on AI verifier result
  const finalStatus   = aiVerification.approved ? "published" : "pending";
  const finalPublishedAt = aiVerification.approved ? new Date().toISOString() : undefined;

  // ── 3. VISUAL SEO & IMAGE GENERATION ──
  const safePrompt       = verifiedBlogData.imagePrompt.replace(/[^a-zA-Z0-9 ]/g, "").trim().split(" ").slice(0, 6).join(" ");
  const visualAesthetic  = "luxury architectural interior photography, elegant Indian event space, cinematic lighting, NO TEXT, NO PEOPLE";
  const encodedPrompt    = encodeURIComponent(`${safePrompt}, ${visualAesthetic}`);

  // FIX: The Pollinations API key used to be appended to the public image URL
  // via &key=… — that puts the key in browser DevTools, the page HTML, every
  // CDN cache, and any proxy logs. Removed the key embedding entirely; the
  // endpoint is rate-limited but works without auth for typical use. If the
  // user needs authenticated Pollinations calls, route through an
  // authenticated proxy (out of scope for this fix).
  const seed             = Math.floor(Math.random() * 100000);
  const dynamicCoverImage = `https://gen.pollinations.ai/image/${encodedPrompt}?width=1200&height=630&model=flux&seed=${seed}`;

  // ── 4. ATOMIC DATABASE PUBLISH ──
  const cleanSlug        = verifiedBlogData.slug.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const finalSlug        = `${cleanSlug}-${Math.random().toString(36).substring(2, 6)}`;
  const currentDateISO   = new Date().toISOString();

  const newBlog = {
    title:         verifiedBlogData.title,
    slug:          finalSlug,
    excerpt:       verifiedBlogData.excerpt, 
    body:          verifiedBlogData.body,
    category:      verifiedBlogData.category || "Venue Guide",
    coverImage:    dynamicCoverImage,
    coverImageAlt: verifiedBlogData.imageAltText, 
    tags:          verifiedBlogData.seoKeywords || [],
    // FIX: status is now determined by the AI verifier, not hardcoded to "published"
    status:      finalStatus,
    // FIX: publishedAt is only set when the post is actually approved for publication
    publishedAt: finalPublishedAt ?? null,
    createdAt:   currentDateISO,
    updatedAt:   currentDateISO,
    authorName:  verifiedBlogData.authorName || "Citiviser Editorial",
    authorBio:   verifiedBlogData.authorBio  || `Local Event Specialist in ${targetCity}`,
    readTime:    calculateReadTime(verifiedBlogData.body),
    aiApproved:  aiVerification.approved,
    aiReason:    aiVerification.reason,
    seoTitle:    `${verifiedBlogData.title} | Citiviser`,
    views:       0,
  };

  try {
    await adminDb.collection("blogs").doc(finalSlug).set(newBlog);

    // ── 5. EDGE PURGE — only revalidate if post is actually live ──
    if (finalStatus === "published") {
      revalidatePath("/blog", "page");
      revalidatePath("/", "layout");
    }

    return NextResponse.json({ 
      success:          true, 
      message:          finalStatus === "published"
                          ? "Peak-Quality Auto-Blog Published Successfully!"
                          : "Blog generated but queued for manual review (AI verifier rejected).",
      slug:             finalSlug,
      status:           finalStatus,
      aiVerified:       aiVerification.approved,
      aiReason:         aiVerification.reason,
      city:             targetCity,
      attemptsRequired: attempts,
    });

  } catch (error: any) {
    console.error("Critical Publishing Phase Failure:", error);
    return NextResponse.json({ error: "Publishing phase failed.", details: error.message }, { status: 500 });
  }
}
