import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import Groq from "groq-sdk";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // Max execution time for Vercel Cron

const calculateReadTime = (text: string): string => {
  const words = text.trim().split(/\s+/).length;
  return `${Math.ceil(words / 200)} min read`;
};

export async function GET(request: Request) {
  // ── 1. VERCEL CRON SECURITY ─────────────────────────────────────────────
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized. Invalid Cron Secret." }, { status: 401 });
  }

  if (!process.env.GROQ_API_KEY) {
    return NextResponse.json({ error: "Missing GROQ_API_KEY environment variable." }, { status: 500 });
  }

  try {
    const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
    const currentMonthYear = new Date().toLocaleString('en-IN', { month: 'long', year: 'numeric' });

    // ── 2. LONG-TERM MEMORY (Anti-Duplication) ────────────────────────────
    let recentTopics = "None yet.";
    try {
      const recentBlogsSnap = await adminDb.collection("blogs").orderBy("publishedAt", "desc").limit(10).get();
      if (!recentBlogsSnap.empty) {
        recentTopics = recentBlogsSnap.docs.map(doc => doc.data().title).join(" | ");
      }
    } catch (e) {
      console.warn("Memory fetch skipped or failed.");
    }

    // ── 3. THE PLANNER (Strategic AI Intent) ──────────────────────────────
    let strategy = {
      topicIdea: "Insider Tips for Booking Indian Event Spaces",
      targetCity: "New Delhi", 
      targetCategory: "Banquet Hall" 
    };

    try {
      const plannerCompletion = await groq.chat.completions.create({
        model: "llama-3.1-8b-instant", // 🚀 The ultra-fast brain
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: "You are the Head of Growth for Citiviser India. Output STRICTLY valid JSON." },
          { role: "user", content: `Analyze real-world Indian event trends for ${currentMonthYear}. 
            AVOID these previously covered topics: [${recentTopics}].
            Choose a highly-searched, viral, and hyper-specific blog topic related to Indian weddings, corporate offsites, or event planning.
            Return a JSON object with:
            - "topicIdea": A 1-sentence description of the new blog topic.
            - "targetCity": Pick ONE top tier 2/3 Indian city or major hub (e.g., "Jaipur", "Lucknow", "Goa", "New Delhi", "Chandigarh").
            - "targetCategory": Pick ONE: ["Banquet Hall", "Farmhouse", "Resort", "Event Space"].`
          }
        ]
      });
      const parsedStrategy = JSON.parse(plannerCompletion.choices[0]?.message?.content || "{}");
      if (parsedStrategy.topicIdea && parsedStrategy.targetCity) {
        strategy = parsedStrategy;
      }
    } catch (e) {
      console.warn("Planner AI failed, using safe fallback strategy.", e);
    }

    // ── 4. THE RETRIEVER (Dynamic Inventory RAG) ──────────────────────────
    let liveInventoryContext = "";
    try {
      const venuesSnap = await adminDb.collection("venues")
        .where("status", "==", "active")
        .where("city", "==", strategy.targetCity)
        .where("category", "==", strategy.targetCategory)
        .limit(3).get();

      if (!venuesSnap.empty) {
        liveInventoryContext = venuesSnap.docs.map(doc => {
          const v = doc.data();
          return `- **${v.propertyName}** in ${v.city} (Capacity: ${v.capacity || 'N/A'}, Price: ₹${v.price || 'Request Price'}/day. AI-Verified: ${v.aiVerified ? 'Yes' : 'No'})`;
        }).join("\n");
      } else {
        const backupSnap = await adminDb.collection("venues").where("status", "==", "active").limit(3).get();
        if (!backupSnap.empty) {
          liveInventoryContext = backupSnap.docs.map(doc => {
            const v = doc.data();
            return `- **${v.propertyName}** in ${v.city} (Capacity: ${v.capacity || 'N/A'})`;
          }).join("\n");
        } else {
          liveInventoryContext = "No specific venues found. Speak generally about Citiviser's verified inventory and 0% commission.";
        }
      }
    } catch (e) {
      liveInventoryContext = "Speak generally about Citiviser's AI-verified inventory, zero fees, and direct UPI payments.";
    }

    // ── 5. THE WRITER (100% Humanized & Undetectable) ─────────────────────
    let blogData = null;
    let attempts = 0;
    const maxAttempts = 3;

    while (attempts < maxAttempts && !blogData) {
      attempts++;
      try {
        const generatorCompletion = await groq.chat.completions.create({
          model: "llama-3.3-70b-versatile", // 🚀 The heavy, genius writer
          response_format: { type: "json_object" },
          temperature: 0.85, // Slightly higher for more creative, human-like variance
          messages: [
            {
              role: "system",
              content: `You are an actual human event industry veteran living in India, writing for the Citiviser platform. Output STRICTLY valid JSON.
              
              CRITICAL HUMAN-WRITING RULES:
              - DO NOT sound like an AI. 
              - BANNED WORDS: "delve", "testament", "tapestry", "fast-paced world", "unlock", "seamless", "crucial", "moreover", "foster". DO NOT USE THEM.
              - Write conversationally. Use contractions (don't, it's, we've).
              - Write in the first-person plural ("We noticed", "Our team found", "When we talk to property owners...").
              - Be opinionated, punchy, and sound like a real startup founder sharing insider knowledge.`
            },
            {
              role: "user",
              content: `Write an 800+ word, highly engaging, human-sounding blog post.
              
              STRATEGY: ${strategy.topicIdea}
              TARGET REGION: ${strategy.targetCity}
              
              LIVE PLATFORM DATA TO PLUG NATURALLY:
              Drop these exact Citiviser venues casually into the text as recommendations:
              ${liveInventoryContext}
              
              FORMATTING RULES:
              1. Start the body with a "### ⚡ Key Takeaways" bulleted list.
              2. You MUST include one clean Markdown Table comparing concepts, prices, or venue types.
              3. Highlight Citiviser's USPs naturally: 0% platform fees, direct UPI to hosts, 20% advance, and AI-verified fraud protection.
              4. End with a "## Frequently Asked Questions" section with 3 specific Q&As.

              Return a JSON object with EXACTLY these keys:
              - "title": A catchy, human-sounding headline (under 60 chars).
              - "slug": URL friendly version of title.
              - "metaDescription": A punchy SEO meta description (under 155 chars).
              - "excerpt": A 2-sentence conversational hook.
              - "body": The full article in heavily formatted Markdown (H2, H3, bolding, table, lists).
              - "category": Choose ONE: ["Venue Guide", "Wedding Tips", "Corporate Events", "Travel & Stays", "Host Guide", "City Spotlights"].
              - "seoKeywords": Array of 5-7 LSI string keywords.
              - "imagePrompt": A 3 to 5 word literal description of the main subject for a photo. (Example: "luxury outdoor wedding banquet night" or "modern corporate conference hall"). Keep it strictly to physical objects/scenes.`
            }
          ]
        });

        const aiResponse = generatorCompletion.choices[0]?.message?.content;
        if (!aiResponse) throw new Error("Empty response from Groq Generator");
        
        const parsed = JSON.parse(aiResponse);
        if (!parsed.title || !parsed.body || !parsed.slug || !parsed.imagePrompt) {
          throw new Error("Missing required JSON fields from Generator AI");
        }
        blogData = parsed; 
      } catch (err) {
        console.error(`Generator Attempt ${attempts} failed:`, err);
        if (attempts === maxAttempts) throw new Error("Max AI retries reached.");
      }
    }

    if (!blogData) throw new Error("Blog data is null after all attempts.");

    // ── 6. DYNAMIC PHOTOGRAPHY ENGINE (100% Real-Looking Photos) ──────────
    // We force Pollinations to act like a camera by adding hidden photographic modifiers.
    const photographicModifiers = "hyper-realistic, raw 85mm DSLR photography, 4k resolution, unedited real photo, perfectly lit";
    const finalImagePrompt = `${blogData.imagePrompt}, ${photographicModifiers}`;
    const encodedPrompt = encodeURIComponent(finalImagePrompt);
    
    // Seed ensures the image is locked in and doesn't constantly change on refresh
    const dynamicCoverImage = `https://image.pollinations.ai/prompt/${encodedPrompt}?nologo=true&width=1200&height=630&seed=${Date.now()}`;

    // ── 7. FINAL ENRICHMENT & FIREBASE PUBLISH ────────────────────────────
    const cleanSlug = blogData.slug.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');

    const docRef = await adminDb.collection("blogs").add({
      title: blogData.title,
      slug: cleanSlug,
      metaDescription: blogData.metaDescription,
      excerpt: blogData.excerpt,
      body: blogData.body,
      category: blogData.category || "Venue Guide",
      coverImage: dynamicCoverImage, // 🚀 GUARANTEED SAVED URL
      seoKeywords: blogData.seoKeywords || [],
      status: "published",
      publishedAt: new Date(),
      authorName: "Citiviser Event Experts",
      readTime: calculateReadTime(blogData.body),
    });

    return NextResponse.json({ 
      success: true, 
      message: "Humanized SEO Auto-Blog Published with Realistic Photo!", 
      blogId: docRef.id,
      topic: blogData.title,
      imagePrompt: blogData.imagePrompt
    });

  } catch (error: any) {
    console.error("Critical RAG Engine Failure:", error);
    return NextResponse.json({ error: "Autonomous engine failed.", details: error.message }, { status: 500 });
  }
}
