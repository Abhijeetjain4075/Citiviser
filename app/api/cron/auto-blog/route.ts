import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import Groq from "groq-sdk";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // Max execution time for Vercel Cron

const calculateReadTime = (text: string): number => {
  const words = text.trim().split(/\s+/).length;
  return Math.max(1, Math.ceil(words / 200));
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
      const recentBlogsSnap = await adminDb.collection("blogs").orderBy("publishedAt", "desc").limit(15).get();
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
        model: "llama-3.1-8b-instant",
        response_format: { type: "json_object" },
        temperature: 0.9, // 🔥 High temp for maximum variety
        messages: [
          { role: "system", content: "You are the Head of Growth for Citiviser India. Output STRICTLY valid JSON." },
          { role: "user", content: `Analyze real-world Indian event trends for ${currentMonthYear}. 
            CRITICAL: You MUST pick a topic COMPLETELY DIFFERENT from these recently published articles: [${recentTopics}].
            
            Pick a UNIQUE angle: Budget Hacks, Hidden Gems, Luxury Trends, Scam Warnings, or Cultural Deep-Dives.
            Pick a RANDOM Indian city (Tier 1, 2, or 3). Do not just use Delhi/Mumbai every time.
            
            Return a JSON object with:
            - "topicIdea": A 1-sentence description of the highly unique blog topic.
            - "targetCity": Pick ONE specific Indian city.
            - "targetCategory": Pick ONE: ["Venue Guide", "Wedding Tips", "Corporate Events", "Travel & Stays"].`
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
        .limit(3).get();

      if (!venuesSnap.empty) {
        liveInventoryContext = venuesSnap.docs.map(doc => {
          const v = doc.data();
          return `- **${v.propertyName}** in ${v.city} (Capacity: ${v.capacity || 'N/A'}, Price: ₹${v.price || 'Request Price'}/day. AI-Verified: ${v.aiVerified ? 'Yes' : 'No'})`;
        }).join("\n");
      } else {
        liveInventoryContext = "No specific venues found. Speak generally about Citiviser's verified inventory, 20% UPI advance, and 0% commission.";
      }
    } catch (e) {
      liveInventoryContext = "Speak generally about Citiviser's AI-verified inventory, zero fees, and direct UPI payments.";
    }

    // ── 5. THE WRITER (1200+ Words & Undetectable) ─────────────────────
    let blogData = null;
    let attempts = 0;
    const maxAttempts = 3;

    while (attempts < maxAttempts && !blogData) {
      attempts++;
      try {
        const generatorCompletion = await groq.chat.completions.create({
          model: "llama-3.3-70b-versatile", 
          response_format: { type: "json_object" },
          temperature: 0.8, 
          max_tokens: 4500, // 🔥 FORCE the AI to use maximum brainpower and length
          messages: [
            {
              role: "system",
              content: `You are an expert Indian event planner and writer for Citiviser. Output STRICTLY valid JSON.
              
              CRITICAL HUMAN-WRITING RULES:
              - DO NOT sound like an AI. BANNED WORDS: "delve", "testament", "tapestry", "fast-paced world", "seamless", "moreover", "foster".
              - Write conversationally. Use contractions (don't, it's, we've).
              - Write in the first-person plural ("We noticed", "Our team found").
              
              CRITICAL LENGTH RULES:
              - The "body" text MUST BE OVER 1000 WORDS LONG.
              - Do not summarize. Expand deeply on every single point. Give examples, specific pricing estimates in INR, and actionable advice.`
            },
            {
              role: "user",
              content: `Write a MASSIVE, highly detailed 1000+ word blog post.
              
              STRATEGY: ${strategy.topicIdea}
              TARGET REGION: ${strategy.targetCity}
              
              LIVE PLATFORM DATA TO PLUG NATURALLY:
              ${liveInventoryContext}
              
              FORMATTING RULES:
              1. Start with an introduction.
              2. Add a "### ⚡ Key Takeaways" bulleted list.
              3. Include at least 5 deep, detailed subheadings (H2s and H3s).
              4. You MUST include one clean Markdown Table comparing concepts, prices, or venue types.
              5. Highlight Citiviser's USPs naturally: 0% platform fees, direct UPI to hosts, 20% advance, and AI-verified fraud protection.
              6. End with a "## Frequently Asked Questions" section with 3 specific Q&As formatted exactly as "Q: ... \n A: ...".

              Return a JSON object with EXACTLY these keys:
              - "title": A catchy, human-sounding headline (under 60 chars).
              - "slug": URL friendly version of title.
              - "metaDescription": A punchy SEO meta description (under 155 chars).
              - "excerpt": A 2-sentence conversational hook.
              - "body": The full 1000+ word article in heavily formatted Markdown.
              - "category": Choose ONE: ["Venue Guide", "Wedding Tips", "Corporate Events", "Travel & Stays", "Host Guide", "City Spotlights"].
              - "seoKeywords": Array of 5-7 LSI string keywords.
              - "imagePrompt": A 3 to 5 word literal description of the main subject for a photo. ONLY use simple words (e.g., "luxury indian wedding banquet night" or "modern corporate conference hall"). NO COMMAS OR WEIRD PUNCTUATION.`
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

    // ── 6. DYNAMIC PHOTOGRAPHY ENGINE (Fix for Missing Images) ──────────
    // Clean the prompt to remove any weird characters that might break the URL
    const safePrompt = blogData.imagePrompt.replace(/[^a-zA-Z0-9 ]/g, '').trim();
    const encodedPrompt = encodeURIComponent(`${safePrompt} highly detailed professional photography`);
    
    // Seed ensures the image is locked in and doesn't change on refresh
    const dynamicCoverImage = `https://image.pollinations.ai/prompt/${encodedPrompt}?nologo=true&width=1200&height=630&seed=${Date.now()}`;

    // ── 7. FINAL ENRICHMENT & FIREBASE PUBLISH ────────────────────────────
    const cleanSlug = blogData.slug.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');

    // 🔥 FIXED: Storing dates as pure ISO Strings prevents frontend crashes and the "Today" glitch!
    const currentDateISO = new Date().toISOString();

    const docRef = await adminDb.collection("blogs").add({
      title: blogData.title,
      slug: cleanSlug,
      metaDescription: blogData.metaDescription,
      excerpt: blogData.excerpt,
      body: blogData.body,
      category: blogData.category || "Venue Guide",
      coverImage: dynamicCoverImage,
      seoKeywords: blogData.seoKeywords || [],
      status: "published",
      publishedAt: currentDateISO, // Saves perfectly to the database
      createdAt: currentDateISO,
      updatedAt: currentDateISO,
      authorName: "Citiviser Event Experts",
      readTime: calculateReadTime(blogData.body),
    });

    return NextResponse.json({ 
      success: true, 
      message: "Humanized SEO Auto-Blog Published with Realistic Photo!", 
      blogId: docRef.id,
      topic: blogData.title,
      imagePrompt: safePrompt
    });

  } catch (error: any) {
    console.error("Critical RAG Engine Failure:", error);
    return NextResponse.json({ error: "Autonomous engine failed.", details: error.message }, { status: 500 });
  }
}

