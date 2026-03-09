import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import Groq from "groq-sdk";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // Max execution time for Vercel Cron

// ── 1. CURATED IMAGE POOL ─────────────────────────────────────────────────
const CURATED_IMAGES = [
  "https://images.unsplash.com/photo-1519167758481-83f550bb49b3?auto=format&fit=crop&q=80&w=1200", 
  "https://images.unsplash.com/photo-1464366400600-7168b8af9bc3?auto=format&fit=crop&q=80&w=1200", 
  "https://images.unsplash.com/photo-1511285560929-80b456fea0bc?auto=format&fit=crop&q=80&w=1200", 
  "https://images.unsplash.com/photo-1587162250167-96a1a1db79af?auto=format&fit=crop&q=80&w=1200", 
  "https://images.unsplash.com/photo-1522413452208-9969062f85ea?auto=format&fit=crop&q=80&w=1200"
];

const calculateReadTime = (text: string): string => {
  const words = text.trim().split(/\s+/).length;
  return `${Math.ceil(words / 200)} min read`;
};

export async function GET(request: Request) {
  // ── 2. VERCEL CRON SECURITY ─────────────────────────────────────────────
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

    // ── 3. LONG-TERM MEMORY (Anti-Duplication) ────────────────────────────
    let recentTopics = "None yet.";
    try {
      const recentBlogsSnap = await adminDb.collection("blogs").orderBy("publishedAt", "desc").limit(7).get();
      if (!recentBlogsSnap.empty) {
        recentTopics = recentBlogsSnap.docs.map(doc => doc.data().title).join(" | ");
      }
    } catch (e) {
      console.warn("Memory fetch skipped or failed.");
    }

    // ── 4. THE PLANNER (Strategic AI Intent) ──────────────────────────────
    let strategy = {
      topicIdea: "The Ultimate Event Planning Guide in India",
      targetCity: "New Delhi", 
      targetCategory: "Banquet Hall" 
    };

    try {
      const plannerCompletion = await groq.chat.completions.create({
        model: "llama-3.1-8b-instant", // 🚀 UPDATED LATEST FAST MODEL
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: "You are the Head of SEO Strategy for Citiviser India. Output STRICTLY valid JSON." },
          { role: "user", content: `Analyze Indian event trends for ${currentMonthYear}. 
            AVOID these previously covered topics: [${recentTopics}].
            Choose a highly-searched, viral blog topic related to Indian weddings, corporate offsites, or event planning.
            Return a JSON object with:
            - "topicIdea": A 1-sentence description of the new blog topic.
            - "targetCity": Pick ONE top Indian city (e.g., "New Delhi", "Jaipur", "Goa", "Mumbai", "Lucknow").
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

    // ── 5. THE RETRIEVER (Dynamic Inventory RAG) ──────────────────────────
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
        // Fallback: Just grab the top 3 active venues platform-wide
        const backupSnap = await adminDb.collection("venues").where("status", "==", "active").limit(3).get();
        if (!backupSnap.empty) {
          liveInventoryContext = backupSnap.docs.map(doc => {
            const v = doc.data();
            return `- **${v.propertyName}** in ${v.city} (Capacity: ${v.capacity || 'N/A'})`;
          }).join("\n");
        } else {
          liveInventoryContext = "No specific venues found. Speak generally about Citiviser's verified inventory in India.";
        }
      }
    } catch (e) {
      liveInventoryContext = "Speak generally about Citiviser's AI-verified inventory, zero fees, and direct UPI payments.";
    }

    // ── 6. THE GENERATOR (SEO, AEO, GEO, E-E-A-T Mastermind) ──────────────
    let blogData = null;
    let attempts = 0;
    const maxAttempts = 3;

    while (attempts < maxAttempts && !blogData) {
      attempts++;
      try {
        const generatorCompletion = await groq.chat.completions.create({
          model: "llama-3.3-70b-versatile", // 🚀 UPDATED LATEST HEAVY MODEL
          response_format: { type: "json_object" },
          temperature: 0.7, 
          messages: [
            {
              role: "system",
              content: "You are an elite Growth Hacker, SEO expert, and Event Industry Veteran for Citiviser. Output STRICTLY valid JSON."
            },
            {
              role: "user",
              content: `Write a world-class, 800+ word blog post designed to rank #1 on Google and dominate AI Overviews (ChatGPT/Perplexity).
              
              STRATEGY: ${strategy.topicIdea}
              TARGET REGION: ${strategy.targetCity}
              
              LIVE RAG DATA (USE THIS):
              You MUST organically name-drop these actual Citiviser venues to drive sales:
              ${liveInventoryContext}
              
              MANDATORY OPTIMIZATION RULES:
              1. E-E-A-T (Trust & Expertise): Write in the first-person plural ("We", "Our data shows", "Having facilitated hundreds of bookings..."). Sound like a highly authoritative Indian event expert.
              2. GEO & AEO (Generative/Answer Engine Optimization): 
                 - Start the body with a "### ⚡ Key Takeaways" bulleted list. AI engines scrape this first.
                 - You MUST include at least one Markdown Table comparing concepts, prices, or venue types.
                 - Use bolding for key LSI (Latent Semantic Indexing) keywords throughout the text.
              3. Conversion Copywriting: Seamlessly transition the reader into a buyer by highlighting Citiviser's USPs: Zero platform fees, direct UPI to hosts, 20% advance, and AI-verified fraud protection.
              4. FAQ Schema: End with an "## Frequently Asked Questions" section containing 3 highly specific Q&As.

              Return a JSON object with EXACTLY these keys:
              - "title": A magnetic, click-optimized SEO headline (under 60 chars).
              - "slug": URL friendly version of title.
              - "metaDescription": A punchy SEO meta description (under 155 chars).
              - "excerpt": A 2-sentence summary.
              - "body": The full article in heavily formatted Markdown (H2, H3, bold text, tables, lists).
              - "category": Choose exactly one: ["Venue Guide", "Wedding Tips", "Corporate Events", "Travel & Stays", "Host Guide", "City Spotlights"].
              - "seoKeywords": Array of 5-7 LSI string keywords.`
            }
          ]
        });

        const aiResponse = generatorCompletion.choices[0]?.message?.content;
        if (!aiResponse) throw new Error("Empty response from Groq Generator");
        
        const parsed = JSON.parse(aiResponse);
        if (!parsed.title || !parsed.body || !parsed.slug || !parsed.metaDescription) {
          throw new Error("Missing required JSON fields from Generator AI");
        }
        blogData = parsed; 
      } catch (err) {
        console.error(`Generator Attempt ${attempts} failed:`, err);
        if (attempts === maxAttempts) throw new Error("Max AI retries reached.");
      }
    }

    if (!blogData) throw new Error("Blog data is null after all attempts.");

    // ── 7. FINAL ENRICHMENT & FIREBASE PUBLISH ────────────────────────────
    const randomImage = CURATED_IMAGES[Math.floor(Math.random() * CURATED_IMAGES.length)];
    const cleanSlug = blogData.slug.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');

    const docRef = await adminDb.collection("blogs").add({
      title: blogData.title,
      slug: cleanSlug,
      metaDescription: blogData.metaDescription,
      excerpt: blogData.excerpt,
      body: blogData.body,
      category: blogData.category || "Venue Guide",
      coverImage: randomImage,
      seoKeywords: blogData.seoKeywords || [],
      status: "published",
      publishedAt: new Date(),
      authorName: "Citiviser Event Experts",
      readTime: calculateReadTime(blogData.body),
    });

    return NextResponse.json({ 
      success: true, 
      message: "God-Tier SEO/GEO Auto-Blog Published!", 
      blogId: docRef.id,
      topic: blogData.title,
      strategyUsed: strategy
    });

  } catch (error: any) {
    console.error("Critical RAG Engine Failure:", error);
    return NextResponse.json({ error: "Autonomous engine failed.", details: error.message }, { status: 500 });
  }
}
