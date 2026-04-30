// app/api/cron/auto-blog/route.ts
import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import Groq from "groq-sdk";
import { revalidatePath } from "next/cache";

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
  // Safely extracting variables from the wildcard import to prevent AI hallucinations
  const targetCity = RankEngine.TARGET_CITIES[Math.floor(Math.random() * RankEngine.TARGET_CITIES.length)];
  const targetCategory = RankEngine.VENUE_CATEGORIES_SEO[Math.floor(Math.random() * RankEngine.VENUE_CATEGORIES_SEO.length)];
  
  // Calculating the exact Spiderweb Link to force the AI to inject it
  const seoLinks = RankEngine.getSpiderwebLinks(targetCity, targetCategory);
  const primaryLink = seoLinks[0]; 
  // ── 2. THE RECURSIVE QUALITY LOOP ──
  let attempts = 0;
  let verifiedBlogData = null;
  const maxAttempts = 3;

  console.log(`🚀 Initiating Peak Blog Generation for ${targetCategory} in ${targetCity}...`);

  while (attempts < maxAttempts && !verifiedBlogData) {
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
      const rawResponse = generatorCompletion.choices[0]?.message?.content || "{}";
      const sanitizedResponse = rawResponse.replace(/```json\n?|\n?```/g, '').trim();
      const parsedData = JSON.parse(sanitizedResponse);

      // C. STRICT VERIFICATION PHASE (The AI Auditor)
      let score = 100;
      let feedback = [];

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
        console.log(`✅ Passed Verification with score: ${score}`);
      } else {
        console.warn(`❌ Failed Verification (Score: ${score}). Issues: ${feedback.join(", ")}`);
      }

    } catch (err) {
      console.error(`Generator Error on Attempt ${attempts}:`, err);
    }
  }

  if (!verifiedBlogData) {
    return NextResponse.json({ error: "Failed to generate a verified, peak-quality blog after 3 attempts. Aborting to protect SEO." }, { status: 500 });
  }
    // ── 3. VISUAL SEO & IMAGE GENERATION ──
  const safePrompt = verifiedBlogData.imagePrompt.replace(/[^a-zA-Z0-9 ]/g, '').trim().split(' ').slice(0, 6).join(' ');
  const visualAesthetic = "luxury architectural interior photography, elegant Indian event space, cinematic lighting, NO TEXT, NO PEOPLE";
  const encodedPrompt = encodeURIComponent(`${safePrompt}, ${visualAesthetic}`);
  
  const pollApiKey = process.env.POLLINATIONS_API_KEY || "";
  const dynamicCoverImage = `https://gen.pollinations.ai/image/${encodedPrompt}?width=1200&height=630&model=flux&seed=${Math.floor(Math.random() * 100000)}${pollApiKey ? `&key=${pollApiKey}` : ''}`;

  // ── 4. ATOMIC DATABASE PUBLISH ──
  const cleanSlug = verifiedBlogData.slug.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const finalSlug = `${cleanSlug}-${Math.random().toString(36).substring(2, 6)}`;
  const currentDateISO = new Date().toISOString();

  const newBlog = {
    title: verifiedBlogData.title,
    slug: finalSlug,
    excerpt: verifiedBlogData.excerpt, 
    body: verifiedBlogData.body,
    category: verifiedBlogData.category || "Venue Guide",
    coverImage: dynamicCoverImage,
    coverImageAlt: verifiedBlogData.imageAltText, 
    tags: verifiedBlogData.seoKeywords || [],
    status: "published",
    publishedAt: currentDateISO, 
    createdAt: currentDateISO,
    updatedAt: currentDateISO,
    authorName: verifiedBlogData.authorName || "Citiviser Editorial",
    authorBio: verifiedBlogData.authorBio || `Local Event Specialist in ${targetCity}`,
    readTime: calculateReadTime(verifiedBlogData.body),
    aiApproved: true, 
    seoTitle: `${verifiedBlogData.title} | Citiviser`,
    views: 0
  };

  try {
    // Write the verified masterpiece to Firestore
    await adminDb.collection("blogs").doc(finalSlug).set(newBlog);

    // ── 5. EDGE PURGE FOR INSTANT INDEXING ──
    // Makes the blog dynamically appear without needing a static rebuild
    revalidatePath("/blog", "page");
    revalidatePath("/", "layout");

    return NextResponse.json({ 
      success: true, 
      message: "Peak-Quality Auto-Blog Published Successfully!", 
      slug: finalSlug,
      city: targetCity,
      attemptsRequired: attempts
    });

  } catch (error: any) {
    console.error("Critical Publishing Phase Failure:", error);
    return NextResponse.json({ error: "Publishing phase failed.", details: error.message }, { status: 500 });
  }
}
