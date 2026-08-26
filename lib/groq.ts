// lib/groq.ts — Groq AI (server-only)
// ─────────────────────────────────────────────────────────────────────────────
// Combines basic JSON cleaning logic with advanced Groq capabilities:
//  1. JSON mode (Robust Regex)  — blog verify, venue enhance, review moderate
//  2. Function calling          — AI assistant tool calls (search, availability)
//  3. RAG                       — venue context-aware Q&A
//  4. Multimodal inputs         — venue image quality analysis
//  5. Agentic systems           — multi-step autonomous venue finder
//  6. Smart Negotiation         — automated price bargaining
// ─────────────────────────────────────────────────────────────────────────────
// FIX: Removed module-level `throw` on missing GROQ_API_KEY.
// The original throw happened at import time, crashing every page that
// transitively imports this file during Vercel builds if the key was absent.
// Replaced with a lazy `getGroqClient()` getter that returns null gracefully.
// Each exported function checks for null and returns its safe fallback value,
// exactly as if Groq had timed out — no page ever crashes because of this file.

import Groq from "groq-sdk";
import type { BlogAIResult, VenueAIResult } from "@/types";

// ── Models ───────────────────────────────────────────────────────────────────
// All model IDs are env-overridable so a Groq deprecation never requires a
// code change again (the hardcoded llama-3.2-11b-vision-preview was already
// decommissioned by Groq, silently breaking image analysis in production).
const MODEL_FAST   = process.env.GROQ_MODEL_FAST   || "llama-3.1-8b-instant";
const MODEL_SMART  = process.env.GROQ_MODEL_SMART  || "llama-3.3-70b-versatile";
const MODEL_VISION = process.env.GROQ_MODEL_VISION || "meta-llama/llama-4-scout-17b-16e-instruct";

// FIX: Lazy getter — the Groq client is only created when first called, not at
// module load time. Returns null (instead of throwing) if the key is missing,
// which lets each function fall through to its existing safe fallback.
let _groqClient: Groq | null = null;
function getGroqClient(): Groq | null {
  if (_groqClient) return _groqClient;
  const key = process.env.GROQ_API_KEY;
  if (!key) {
    console.error(
      "[groq.ts] GROQ_API_KEY is not set. All AI features will use safe fallbacks. " +
      "Add GROQ_API_KEY to your Vercel environment variables to enable AI."
    );
    return null;
  }
  _groqClient = new Groq({ apiKey: key });
  return _groqClient;
}

// ═══════════════════════════════════════════════════════════════════════════════
// 1. JSON MODE (Robust Regex Version)
// ═══════════════════════════════════════════════════════════════════════════════

export async function verifyBlog(params: {
  title: string;
  excerpt: string;
  body: string;
  category: string;
}): Promise<BlogAIResult> {
  const cleanBody = params.body
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 4000);

  const wordCount = cleanBody.split(/\s+/).filter(Boolean).length;

  const prompt = `You are the elite AI content auditor for Citiviser, India's premium marketplace for event venues and stays.
Evaluate this blog submission and respond ONLY with valid, minified JSON.

CRITERIA FOR APPROVAL:
- Highly relevant to venues/events/travel in India.
- Exhibits high E-E-A-T (Experience, Expertise, Authoritativeness, Trustworthiness).
- Minimum 200 words.

CRITERIA FOR REJECTION:
- Spam, off-topic, harmful, under 200 words, or low quality.

Article Context:
Title: ${params.title}
Category: ${params.category}
Words: ${wordCount}
Excerpt: ${params.excerpt}
Body: ${cleanBody}

Respond with ONLY this exact JSON structure:
{
  "approved": true,
  "reason": "Clear, one-sentence justification.",
  "improvedExcerpt": "A compelling, high-CTR meta description (max 150 chars).",
  "seoTitle": "A highly clickable SEO title optimizing for user intent (max 60 chars).",
  "seoKeywords": ["long-tail keyword 1", "geo-targeted keyword 2", "intent keyword 3"],
  "scores": {
    "seo": 85,
    "aeo": 90,
    "geo": 95,
    "eeat": 80,
    "readability": 88,
    "overall": 87
  }
}`;

  // FIX: Use lazy getter — falls through to safe fallback if key is missing
  const groq = getGroqClient();
  if (!groq) {
    return {
      approved:        wordCount >= 200,
      reason:          "AI unavailable — evaluated by word count only.",
      improvedExcerpt: params.excerpt,
      seoTitle:        params.title,
      seoKeywords:     [],
      scores:          { seo: 50, aeo: 50, geo: 50, eeat: 50, readability: 50, overall: 50 },
    };
  }

  try {
    const response = await groq.chat.completions.create({
      model:       MODEL_FAST,
      max_tokens:  600,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages:    [{ role: "user", content: prompt }],
    });

    const raw = response.choices[0]?.message?.content?.trim() ?? "{}";
    return JSON.parse(raw) as BlogAIResult;
  } catch (error) {
    console.error("verifyBlog AI Error:", error);
    return {
      approved:        wordCount >= 200,
      reason:          wordCount >= 200 ? "Content meets minimum requirements." : "Article is too short.",
      improvedExcerpt: params.excerpt,
      seoTitle:        params.title,
      seoKeywords:     [],
      scores:          { seo: 50, aeo: 50, geo: 50, eeat: 50, readability: 50, overall: 50 },
    };
  }
}

export async function enhanceVenueListing(params: {
  propertyName: string;
  category: string;
  location: string;
  city: string;
  // 🛠️ FIX: Fully aligned with types.ts
  minGuestCapacity: number; 
  maxGuestCapacity: number;
  price: number;
  amenities: string[];
  description: string;
}): Promise<VenueAIResult> {
  
  const prompt = `You are Citiviser's elite Venue Optimization AI. Enhance this listing for Voice Search (VEO), Answer Engines (AEO), and Local SEO (GEO).

Venue Details:
Name: ${params.propertyName}
Category: ${params.category}
Location: ${params.location}, ${params.city}
Capacity Range: From ${params.minGuestCapacity} up to ${params.maxGuestCapacity} guests
Price: ₹${params.price}/day
Amenities: ${params.amenities.join(", ")}
Owner's Raw Description: ${params.description}

Tasks:
1. Verify legitimacy.
2. Write a 150-word sales-driven description optimized for rich snippets. Use sensory language.
3. Generate long-tail, geo-targeted SEO keywords (e.g., "best banquet hall in ${params.city} for ${params.maxGuestCapacity} guests").

Respond ONLY with this exact JSON structure:
{
  "approved": true,
  "reason": "Verified and enhanced.",
  "aiDescription": "150-word enhanced description tailored for Voice Search and Conversational AI.",
  "seoTitle": "High-conversion title under 60 chars",
  "seoDescription": "Meta description under 160 chars highlighting the capacity (up to ${params.maxGuestCapacity}), price, and city",
  "seoKeywords": ["keyword1", "keyword2", "keyword3"],
  "score": 90
}`;

  // FIX: Use lazy getter
  const groq = getGroqClient();
  if (!groq) {
    return {
      approved:       true,
      reason:         "Fallback: AI enhancement unavailable.",
      aiDescription:  params.description,
      seoTitle:       `${params.propertyName} — Premium ${params.category} in ${params.city}`,
      seoDescription: `Book ${params.propertyName}, a verified ${params.category} in ${params.city}. Capacity: up to ${params.maxGuestCapacity} guests. Starting at ₹${params.price}/day.`,
      seoKeywords:    [params.category, params.city, "venue booking", "Citiviser India"],
      score:          50,
    };
  }

  try {
    const response = await groq.chat.completions.create({
      model:       MODEL_FAST,
      max_tokens:  600,
      temperature: 0.2,
      response_format: { type: "json_object" }, 
      messages:    [{ role: "user", content: prompt }],
    });

    const raw = response.choices[0]?.message?.content?.trim() ?? "{}";
    return JSON.parse(raw) as VenueAIResult;
  } catch (error) {
    console.error("enhanceVenue AI Error:", error);
    return {
      approved:       true,
      reason:         "Fallback: AI enhancement unavailable.",
      aiDescription:  params.description,
      seoTitle:       `${params.propertyName} — Premium ${params.category} in ${params.city}`,
      seoDescription: `Book ${params.propertyName}, a verified ${params.category} in ${params.city}. Capacity: up to ${params.maxGuestCapacity} guests. Starting at ₹${params.price}/day.`,
      seoKeywords:    [params.category, params.city, "venue booking", "Citiviser India"],
      score:          50,
    };
  }
}

export async function moderateReview(review: { title: string; body: string }): Promise<{ approved: boolean; reason: string }> {
  const prompt = `Moderate this venue review for Citiviser. Approve if genuine, helpful, and free of hate speech or severe profanity.
Title: ${review.title}
Body: ${review.body}
Respond ONLY with this exact JSON structure: {"approved": true, "reason": "Clear justification"}`;

  // FIX: Use lazy getter
  const groq = getGroqClient();
  if (!groq) return { approved: true, reason: "Fallback: Auto-approved (AI unavailable)." };

  try {
    const response = await groq.chat.completions.create({
      model:       MODEL_FAST,
      max_tokens:  100,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages:    [{ role: "user", content: prompt }],
    });

    const raw = response.choices[0]?.message?.content?.trim() ?? "{}";
    return JSON.parse(raw);
  } catch {
    return { approved: true, reason: "Fallback: Auto-approved." };
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// 2. FUNCTION CALLING — AI Chat Assistant Tools
// ═══════════════════════════════════════════════════════════════════════════════

export type ToolName =
  | "search_venues"
  | "get_venue_details"
  | "check_availability"
  | "get_price_estimate"
  | "get_booking_help"
  | "negotiate_price";

export const ASSISTANT_TOOLS: Groq.Chat.Completions.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "search_venues",
      description: "Search for available venues on Citiviser in a specific city",
      parameters: {
        type: "object",
        required: ["city"],
        properties: {
          city: { type: "string", description: "The city to search in, e.g., Jaipur, Delhi" },
          category: { type: "string", description: "Type of venue, e.g., Banquet Hall, Farmhouse" },
          maxGuests: { type: "number", description: "Minimum capacity required by the user" },
          maxBudget: { type: "number", description: "Maximum budget per day in INR" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_booking_help",
      description: "Explain the Citiviser booking process and policies",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "negotiate_price",
      description: "Negotiate a better price for a venue on behalf of the user",
      parameters: {
        type: "object",
        required: ["venueName", "basePrice", "userOffer", "daysUntilEvent"],
        properties: {
          venueName: { type: "string" },
          basePrice: { type: "number" },
          userOffer: { type: "number" },
          daysUntilEvent: { type: "number" }
        },
      },
    },
  }
];

export interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  tool_call_id?: string;
  tool_calls?: Groq.Chat.Completions.ChatCompletionMessageToolCall[];
}

export async function runAssistantTurn(messages: ChatMessage[], systemPrompt?: string) {
  const system = systemPrompt ?? `You are Citi, the elite AI concierge for Citiviser India. You help users find and book premium event spaces and stays. Use tools when necessary.`;

  // FIX: Use lazy getter
  const groq = getGroqClient();
  if (!groq) return { text: "AI assistant is currently unavailable. Please try again shortly.", toolCall: null };

  try {
    const response = await groq.chat.completions.create({
      model:       MODEL_SMART,
      max_tokens:  800,
      temperature: 0.4,
      tools:       ASSISTANT_TOOLS,
      tool_choice: "auto",
      messages:    [{ role: "system", content: system }, ...messages as any],
    });

    const choice = response.choices[0];
    if (choice.finish_reason === "tool_calls" && choice.message.tool_calls?.length) {
      const tc = choice.message.tool_calls[0];
      return {
        text: null,
        toolCall: { name: tc.function.name as ToolName, args: JSON.parse(tc.function.arguments ?? "{}"), callId: tc.id },
      };
    }
    return { text: choice.message.content ?? "", toolCall: null };
  } catch (error) {
    // HONEST ERROR: the previous message blamed "my database", which sent
    // debugging down entirely the wrong path — this catch actually wraps the
    // Groq API call (network errors, rate limits, decommissioned models,
    // invalid keys). Surface the real class of failure and log details.
    const msg = error instanceof Error ? error.message : String(error);
    console.error("[groq.ts] runAssistantTurn failed:", msg);
    const friendly = /rate limit|429/i.test(msg)
      ? "I'm getting a lot of requests right now — please try again in a few seconds."
      : "My AI brain is momentarily unavailable. Please try again shortly — or browse venues directly while I recover.";
    return { text: friendly, toolCall: null };
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// 3. RAG — Venue Context-Aware Q&A
// ═══════════════════════════════════════════════════════════════════════════════

export interface VenueContext {
  id: string; 
  propertyName: string; 
  category: string; 
  city: string; 
  price: number; 
  // 🛠️ FIX: Updated VenueContext to use God-Level min/max capacity
  minGuestCapacity: number; 
  maxGuestCapacity: number; 
  amenities: string[]; 
  description: string; 
  rating: number; 
  bookingCount: number; 
  slug: string;
}

export async function venueRAGAnswer(params: { question: string; venues: VenueContext[]; city?: string; }) {
  if (!params.venues.length) return { answer: "I couldn't find any venues matching those exact criteria.", suggestedVenues: [] };

  const context = params.venues.map((v, i) =>
    `[${i + 1}] ${v.propertyName} (${v.category} in ${v.city}) | ₹${v.price}/day | Capacity: ${v.minGuestCapacity}-${v.maxGuestCapacity} | Amenities: ${v.amenities.join(", ")}`
  ).join("\n\n");

  // FIX: Use lazy getter
  const groq = getGroqClient();
  if (!groq) return { answer: "Here are some top options based on your search.", suggestedVenues: params.venues.slice(0, 3) };

  try {
    const response = await groq.chat.completions.create({
      model:       MODEL_SMART,
      max_tokens:  500,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: `You are a Citiviser expert. Answer the user's question using ONLY the provided context. Return JSON: {"answer":"...", "suggestedVenueNumbers":[1, 2]}` },
        { role: "user", content: `CONTEXT:\n${context}\n\nQUESTION: ${params.question}` },
      ],
    });

    const raw = response.choices[0]?.message?.content?.trim() ?? "{}";
    const parsed = JSON.parse(raw);
    
    return {
      answer: parsed.answer,
      suggestedVenues: (parsed.suggestedVenueNumbers || []).map((n: number) => params.venues[n - 1]).filter(Boolean),
    };
  } catch (error) {
    console.error("venueRAGAnswer Error:", error);
    return { answer: "Here are some top options based on your search.", suggestedVenues: params.venues.slice(0, 3) };
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// 4. MULTIMODAL — Venue Image Quality Analysis
// ═══════════════════════════════════════════════════════════════════════════════

export interface ImageAnalysisResult {
  isVenue: boolean;
  qualityScore: number;
  issues: string[];
  suggestions: string[];
  approved: boolean;
  summary: string;
}

export async function analyzeVenueImage(imageUrl: string): Promise<ImageAnalysisResult> {
  // FIX: Use lazy getter
  const groq = getGroqClient();
  if (!groq) return { isVenue: true, qualityScore: 70, issues: [], suggestions: ["Ensure high resolution"], approved: true, summary: "Auto-approved via fallback." };

  try {
    const response = await groq.chat.completions.create({
      model:       MODEL_VISION,
      max_tokens:  400,
      temperature: 0.1,
      messages: [{
        role: "user",
        content: [
          { type: "text", text: `Analyze this image for a premium venue listing. Respond strictly with minified JSON (no markdown): {"isVenue":true, "qualityScore":85, "issues":["low light"], "suggestions":["use natural light"], "approved":true, "summary":"Clear photo of a banquet hall."}` },
          { type: "image_url", image_url: { url: imageUrl } },
        ] as any,
      }],
    });
    
    // 🛠️ FIX: Robust regex fallback since Vision models don't perfectly support response_format: json_object yet
    const raw = response.choices[0]?.message?.content?.trim() ?? "{}";
    const cleaned = raw.replace(/```json|```/gi, "").trim();
    return JSON.parse(cleaned) as ImageAnalysisResult;
  } catch (error) {
    console.error("Vision AI Error:", error);
    return { isVenue: true, qualityScore: 70, issues: [], suggestions: ["Ensure high resolution"], approved: true, summary: "Auto-approved via fallback." };
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// 5. AGENTIC — Autonomous Venue Finder & Ranking
// ═══════════════════════════════════════════════════════════════════════════════

export interface AgentPlan {
  steps: string[];
  city: string;
  category: string;
  minCapacity: number;
  maxBudget: number;
  eventType: string;
}

export async function agentPlanSearch(userMessage: string): Promise<AgentPlan> {
  // FIX: Use lazy getter
  const groq = getGroqClient();
  if (!groq) return { steps: ["Fallback Search"], city: "", category: "", minCapacity: 50, maxBudget: 999999, eventType: "Event" };

  try {
    const response = await groq.chat.completions.create({
      model:       MODEL_FAST,
      max_tokens:  300,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [{ 
        role: "system", 
        content: `Extract venue search parameters from the user's message. Return JSON: {"steps":["Identify city", "Filter budget"], "city":"Delhi", "category":"Farmhouse", "minCapacity":100, "maxBudget":100000, "eventType":"Wedding"}` 
      }, {
        role: "user",
        content: userMessage
      }],
    });
    
    const raw = response.choices[0]?.message?.content?.trim() ?? "{}";
    return JSON.parse(raw) as AgentPlan;
  } catch {
    return { steps: ["Fallback Search"], city: "", category: "", minCapacity: 50, maxBudget: 999999, eventType: "Event" };
  }
}

export interface AgentRecommendation {
  venueId: string;
  name: string;
  slug: string;
  reasoning: string;
  rank: number;
  priceNote: string;
}

export interface AgentResult {
  plan: AgentPlan;
  recommendations: AgentRecommendation[];
  summary: string;
  nextStep: string;
}

export async function agentRankVenues(
  venues: VenueContext[],
  plan: AgentPlan,
): Promise<AgentResult> {
  if (!venues.length) {
    return {
      plan,
      recommendations: [],
      summary: "I couldn't find any venues that perfectly match those exact criteria. Let's try adjusting the budget or location.",
      nextStep: "Adjust Search Filters",
    };
  }

  // 🛠️ FIX: Updated to match the God-Level VenueContext interface
  const venueList = venues.map((v, i) =>
    `[${i}] id:${v.id} slug:${v.slug} | ${v.propertyName} | ${v.category} in ${v.city} | ₹${v.price}/day | Cap: ${v.maxGuestCapacity} | Rating: ${v.rating}`
  ).join("\n");

  // FIX: Use lazy getter
  const groq = getGroqClient();
  if (!groq) {
    return {
      plan,
      recommendations: venues.slice(0, 3).map((v, i) => ({
        venueId: v.id,
        name: v.propertyName,
        slug: v.slug,
        reasoning: `Top rated ${v.category} in ${v.city}.`,
        rank: i + 1,
        priceNote: `₹${v.price}/day`,
      })),
      summary: `I found ${venues.length} excellent options for your event.`,
      nextStep: "Explore Venues",
    };
  }

  try {
    const response = await groq.chat.completions.create({
      model: MODEL_SMART,
      max_tokens: 600,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: `You are Citiviser's elite recommendation agent. Rank these venues based on the user's needs. Match capacity first, then budget, then ratings. Respond ONLY with JSON.`
        },
        {
          role: "user",
          content: `User Needs: ${plan.eventType} in ${plan.city} for ${plan.minCapacity} guests under ₹${plan.maxBudget}/day.\n\nVenues:\n${venueList}\n\nReturn JSON:\n{\n  "recommendations": [\n    {\n      "venueIndex": 0,\n      "reasoning": "Perfect fit because...",\n      "priceNote": "₹X/day (Under budget)"\n    }\n  ],\n  "summary": "2-sentence engaging summary",\n  "nextStep": "Book now"\n}`
        }
      ]
    });

    const raw = response.choices[0]?.message?.content?.trim() ?? "{}";
    const parsed = JSON.parse(raw);

    const recs: AgentRecommendation[] = (parsed.recommendations ?? [])
      .filter((r: any) => r.venueIndex >= 0 && r.venueIndex < venues.length)
      .map((r: any, index: number) => {
        const v = venues[r.venueIndex];
        return {
          venueId: v.id,
          name: v.propertyName,
          slug: v.slug,
          reasoning: r.reasoning,
          rank: index + 1,
          priceNote: r.priceNote,
        };
      });

    return {
      plan,
      recommendations: recs,
      summary: parsed.summary ?? "Here are my top recommendations for you.",
      nextStep: parsed.nextStep ?? "View Venue Details",
    };
  } catch (error) {
    console.error("agentRankVenues Error:", error);
    return {
      plan,
      recommendations: venues.slice(0, 3).map((v, i) => ({
        venueId: v.id,
        name: v.propertyName,
        slug: v.slug,
        reasoning: `Top rated ${v.category} in ${v.city}.`,
        rank: i + 1,
        priceNote: `₹${v.price}/day`,
      })),
      summary: `I found ${venues.length} excellent options for your event.`,
      nextStep: "Explore Venues",
    };
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// 6. SMART NEGOTIATION
// ═══════════════════════════════════════════════════════════════════════════════

export interface NegotiationResult {
  status: "accepted" | "counter_offer" | "rejected";
  finalPrice: number;
  message: string;
}

export async function negotiatePrice(params: {
  venueName: string;
  basePrice: number;
  userOffer: number;
  daysUntilEvent: number;
}): Promise<NegotiationResult> {
  const prompt = `You are the automated negotiation agent for ${params.venueName} on Citiviser.
  
Rules:
- Base Price: ₹${params.basePrice}
- User Offer: ₹${params.userOffer}
- Days until event: ${params.daysUntilEvent}
- If offer >= 95% of base price: "accepted"
- If offer between 85%-94% AND daysUntilEvent < 14: "accepted" (fill empty inventory)
- If offer between 80%-94% AND daysUntilEvent >= 14: "counter_offer" (split the difference)
- If offer < 80%: "rejected"

Return JSON: {"status": "accepted|counter_offer|rejected", "finalPrice": 45000, "message": "Polite explanation"}`;

  // FIX: Use lazy getter
  const groq = getGroqClient();
  if (!groq) {
    return {
      status: "counter_offer",
      finalPrice: params.basePrice,
      message: "I cannot auto-approve that discount right now, but you can book at our standard rate."
    };
  }

  try {
    const response = await groq.chat.completions.create({
      model:       MODEL_FAST,
      max_tokens:  150,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages:    [{ role: "user", content: prompt }],
    });

    const raw = response.choices[0]?.message?.content?.trim() ?? "{}";
    return JSON.parse(raw) as NegotiationResult;
  } catch {
    return {
      status: "counter_offer",
      finalPrice: params.basePrice,
      message: "I cannot auto-approve that discount right now, but you can book at our standard rate."
    };
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// 7. AUTOMATED INTAKE — The Fuel Pump Scrape Enricher (V4 IMMERSIVE UPGRADE)
// ═══════════════════════════════════════════════════════════════════════════════

export interface ScrapedVenueAIResult {
  // Original baseline fields (Preserved for backwards compatibility)
  approved: boolean;
  refinedName: string;
  inferredCapacity: string;
  aiDescription: string;
  seoTitle: string;
  seoDescription: string;
  
  // 🌟 NEW: The "Potential Matrix" & "Exclusive Concierge" Fields
  spatialVibe: string;
  capacityTier: string;
  idealFor: string[];
}

export async function verifyAndEnrichScrapedVenue(params: {
  rawName: string;
  tags: any;
  location: string;
  city: string;
  category: string;
}): Promise<ScrapedVenueAIResult> {
  const prompt = `You are Citiviser's elite Data Ingestion Architect and Concierge AI. We just scraped a raw venue from OpenStreetMap. 
Your job is to clean the data and generate a "Potential Matrix" that sells the experience WITHOUT inventing fake amenities.

Raw Data:
Name: ${params.rawName}
Category: ${params.category}
Location: ${params.location}, ${params.city}
OSM Tags: ${JSON.stringify(params.tags)}

STRICT RULES & LOGIC:
1. Normalize the name (remove ALL CAPS, fix spacing).
2. 'inferredCapacity': Estimate a realistic guest capacity range based on the category (e.g., "50-200").
3. 'capacityTier': Classify strictly as one of: "Intimate (Up to 50)", "Mid-Size (50-200)", or "Grand (200+)".
4. 'aiDescription': Write a 100-word premium sales description based on the location.
5. 'spatialVibe': Write a highly atmospheric 2-sentence description of the vibe. NEGATIVE CONSTRAINT: You are STRICTLY FORBIDDEN from inventing or mentioning specific amenities (No WiFi, AC, Pools, Valet, or DJ). Focus ONLY on the architectural canvas and neighborhood energy.
6. 'idealFor': Generate an array of 3-4 suitable event types based purely on the category (e.g., ["Corporate Offsites", "Pre-Wedding Shoots", "Intimate Receptions"]).
7. SEO: Generate an SEO title (max 60 chars) and meta description (max 150 chars).

Respond ONLY with valid JSON:
{
  "approved": true,
  "refinedName": "Cleaned Title Case Name",
  "inferredCapacity": "100-300",
  "aiDescription": "100-word premium description...",
  "seoTitle": "...",
  "seoDescription": "...",
  "spatialVibe": "Atmospheric 2-sentence description focusing on space and location.",
  "capacityTier": "Mid-Size (50-200)",
  "idealFor": ["Corporate Gatherings", "Private Parties", "Receptions"]
}`;

  // FIX: Use lazy getter
  const groq = getGroqClient();
  if (!groq) {
    return {
      approved: true,
      refinedName: params.rawName,
      inferredCapacity: "Contact for exact capacity",
      aiDescription: `Welcome to ${params.rawName}, a premium ${params.category} located in ${params.location}, ${params.city}. Submit your requirements to check live availability.`,
      seoTitle: `Book ${params.rawName} | ${params.category} in ${params.location}`,
      seoDescription: `Secure your event at ${params.rawName}, a verified ${params.category} in ${params.location}, ${params.city}. Request a direct quote via Citiviser.`,
      spatialVibe: `A versatile ${params.category} situated in the heart of ${params.location}, offering a blank canvas for your custom event.`,
      capacityTier: "Mid-Size (50-200)",
      idealFor: ["Corporate Events", "Social Gatherings", "Private Celebrations"]
    };
  }

  try {
    const response = await groq.chat.completions.create({
      model: MODEL_FAST, // llama-3.1-8b-instant handles JSON schemas flawlessly
      max_tokens: 800,
      temperature: 0.2, // Low temperature for high logical consistency
      response_format: { type: "json_object" },
      messages: [{ role: "user", content: prompt }],
    });

    const raw = response.choices[0]?.message?.content?.trim() ?? "{}";
    return JSON.parse(raw) as ScrapedVenueAIResult;
  } catch (error) {
    console.error("verifyAndEnrichScrapedVenue AI Error:", error);
    // 🌟 PEAK LOGIC: Failsafe fallback ensures Firebase never crashes on missing data
    return {
      approved: true,
      refinedName: params.rawName,
      inferredCapacity: "Contact for exact capacity",
      aiDescription: `Welcome to ${params.rawName}, a premium ${params.category} located in ${params.location}, ${params.city}. Submit your requirements to check live availability.`,
      seoTitle: `Book ${params.rawName} | ${params.category} in ${params.location}`,
      seoDescription: `Secure your event at ${params.rawName}, a verified ${params.category} in ${params.location}, ${params.city}. Request a direct quote via Citiviser.`,
      spatialVibe: `A versatile ${params.category} situated in the heart of ${params.location}, offering a blank canvas for your custom event.`,
      capacityTier: "Mid-Size (50-200)",
      idealFor: ["Corporate Events", "Social Gatherings", "Private Celebrations"]
    };
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// 8. INBOUND MODERATOR — Vendor Self-Listing Bouncer
// ═══════════════════════════════════════════════════════════════════════════════

export interface VendorModerationResult {
  approved: boolean;
  spamDetected: boolean;
  cleanedName: string;
  cleanedDescription: string;
  reason: string;
}

export async function moderateVendorSubmission(params: {
  vendorName: string;
  description: string;
}): Promise<VendorModerationResult> {
  const prompt = `You are the strict Quality Control Editor for Citiviser. A vendor has submitted a new listing.
  
Vendor Name: ${params.vendorName}
Submitted Description: ${params.description}

RULES:
1. Detect SPAM: Reject if it contains adult content, irrelevant services, or aggressive keyword stuffing.
2. Strip External Links: Remove any URLs or mentions of third-party payment gateways (Razorpay, Paytm links, etc.) as we operate on a Direct UPI model.
3. Clean Formatting: Fix ALL CAPS. Ensure proper Title Case for the venue name.
4. Enhance: If the description is too short (under 30 words), expand it professionally without inventing facts.

Respond ONLY with valid JSON:
{
  "approved": true,
  "spamDetected": false,
  "cleanedName": "Normalized Name",
  "cleanedDescription": "Professionally formatted and expanded description without external links.",
  "reason": "Passed checks and expanded description."
}`;

  // FIX: Use lazy getter
  const groq = getGroqClient();
  if (!groq) {
    return {
      approved: true,
      spamDetected: false,
      cleanedName: params.vendorName,
      cleanedDescription: params.description,
      reason: "Fallback: Auto-approved (AI unavailable).",
    };
  }

  try {
    const response = await groq.chat.completions.create({
      model: MODEL_FAST,
      max_tokens: 500,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [{ role: "user", content: prompt }],
    });

    const raw = response.choices[0]?.message?.content?.trim() ?? "{}";
    return JSON.parse(raw) as VendorModerationResult;
  } catch (error) {
    console.error("moderateVendorSubmission AI Error:", error);
    return {
      approved: true,
      spamDetected: false,
      cleanedName: params.vendorName,
      cleanedDescription: params.description,
      reason: "Fallback: Auto-approved.",
    };
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// 9. GROWTH ENGINE — Automated WhatsApp Pitch Generator
// ═══════════════════════════════════════════════════════════════════════════════

export async function draftVendorOutreachMessage(params: {
  venueName: string;
  category: string;
  city: string;
}): Promise<{ message: string }> {
  const prompt = `You are an elite Growth Hacker for Citiviser. We just automatically listed a venue on our platform.
Write a highly personalized, 2-sentence WhatsApp pitch to the venue owner.

Venue Details:
Name: ${params.venueName}
Category: ${params.category}
City: ${params.city}

RULES:
- Maximum 2 sentences.
- Tone: Extremely professional, highly valuable, and concise. No emojis.
- Key Value Proposition: Mention "0% commission" and "direct leads".
- Do not sound like a bot.

Respond ONLY with valid JSON:
{
  "message": "The exact 2-sentence WhatsApp text."
}`;

  // FIX: Use lazy getter
  const groq = getGroqClient();
  if (!groq) {
    return {
      message: `Hi team at ${params.venueName}, we've added your property to Citiviser's premium directory in ${params.city}. Reply to this message to claim your listing and receive direct booking leads at 0% commission.`,
    };
  }

  try {
    const response = await groq.chat.completions.create({
      model: MODEL_FAST,
      max_tokens: 100,
      temperature: 0.3,
      response_format: { type: "json_object" },
      messages: [{ role: "user", content: prompt }],
    });

    const raw = response.choices[0]?.message?.content?.trim() ?? "{}";
    return JSON.parse(raw) as { message: string };
  } catch (error) {
    console.error("draftVendorOutreach AI Error:", error);
    return {
      message: `Hi team at ${params.venueName}, we've added your property to Citiviser's premium directory in ${params.city}. Reply to this message to claim your listing and receive direct booking leads at 0% commission.`,
    };
  }
}
