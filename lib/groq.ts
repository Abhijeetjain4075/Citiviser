// lib/groq.ts — Groq AI (server-only)
// ─────────────────────────────────────────────────────────────────────────────
// Combines basic JSON cleaning logic with advanced Groq capabilities:
//  1. JSON mode (Robust Regex)  — blog verify, venue enhance, review moderate
//  2. Function calling          — AI assistant tool calls (search, availability)
//  3. RAG                       — venue context-aware Q&A
//  4. Multimodal inputs         — venue image quality analysis
//  5. Agentic systems           — multi-step autonomous venue finder
//  6. Smart Negotiation (NEW)   — automated price bargaining
// ─────────────────────────────────────────────────────────────────────────────

import Groq from "groq-sdk";
import type { BlogAIResult, VenueAIResult } from "@/types";

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

// ── Models (Strictly maintained per instructions) ──────────────────────────────
const MODEL_FAST      = "llama-3.1-8b-instant";       
const MODEL_SMART     = "llama-3.3-70b-versatile";    
const MODEL_VISION    = "meta-llama/llama-4-scout-17b-16e-instruct"; 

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

  const prompt = `You are the AI content moderator for Citiviser — India's marketplace for event venues and stays.

Evaluate this blog submission on multiple dimensions and respond ONLY with valid JSON.

APPROVE if: relevant to venues/events/weddings/travel/stays in India, genuine helpful content, 200+ words.
REJECT if: spam, off-topic, harmful, under 200 words, low quality.

Score each dimension 0–100:
- SEO: keyword usage, meta relevance, searchability
- AEO: FAQ potential, question-answer format, featured snippet readiness  
- GEO: India/local targeting, city mentions, regional relevance
- EEAT: expertise signals, author authority, trustworthiness, citations
- Readability: clarity, structure, formatting, grammar

Article:
Title: ${params.title}
Category: ${params.category}
Words: ${wordCount}
Excerpt: ${params.excerpt}
Body: ${cleanBody}

Respond with ONLY this JSON (no markdown, no backticks):
{
  "approved": true,
  "reason": "one sentence",
  "improvedExcerpt": "improved excerpt if approved, empty string if rejected",
  "seoTitle": "better SEO title if approved, empty string if rejected",
  "seoKeywords": ["keyword1", "keyword2", "keyword3"],
  "scores": {
    "seo": 75,
    "aeo": 60,
    "geo": 80,
    "eeat": 55,
    "readability": 70,
    "overall": 68
  }
}`;

  const response = await groq.chat.completions.create({
    model:       MODEL_FAST,
    max_tokens:  600,
    temperature: 0.1,
    messages:    [{ role: "user", content: prompt }],
  });

  const raw     = response.choices[0]?.message?.content?.trim() ?? "";
  const cleaned = raw.replace(/```json|```/gi, "").trim();

  try {
    return JSON.parse(cleaned) as BlogAIResult;
  } catch {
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
  capacity: number;
  price: number;
  amenities: string[];
  description: string;
}): Promise<VenueAIResult> {
  const prompt = `You are an AI assistant for Citiviser, India's venue marketplace. Enhance this venue listing.

Venue details:
Name: ${params.propertyName}
Category: ${params.category}
Location: ${params.location}, ${params.city}
Capacity: ${params.capacity} guests
Price: ₹${params.price}/day
Amenities: ${params.amenities.join(", ")}
Owner description: ${params.description}

Tasks:
1. Check if listing is legitimate (not spam/prohibited)
2. Write an enhanced 150-word SEO-optimised description
3. Generate SEO metadata for India/local search

Respond ONLY with this JSON (no markdown, no backticks):
{
  "approved": true,
  "reason": "one sentence",
  "aiDescription": "150-word enhanced description",
  "seoTitle": "SEO title under 60 chars",
  "seoDescription": "meta description under 160 chars",
  "seoKeywords": ["keyword1", "keyword2", "keyword3", "keyword4", "keyword5"],
  "score": 85
}`;

  const response = await groq.chat.completions.create({
    model:       MODEL_FAST,
    max_tokens:  600,
    temperature: 0.2,
    messages:    [{ role: "user", content: prompt }],
  });

  const raw     = response.choices[0]?.message?.content?.trim() ?? "";
  const cleaned = raw.replace(/```json|```/gi, "").trim();

  try {
    return JSON.parse(cleaned) as VenueAIResult;
  } catch {
    return {
      approved:       true,
      reason:         "Listing approved.",
      aiDescription:  params.description,
      seoTitle:       `${params.propertyName} — ${params.category} in ${params.city}`,
      seoDescription: `Book ${params.propertyName}, a verified ${params.category} in ${params.city}. Capacity: ${params.capacity} guests. Starting ₹${params.price}/day.`,
      seoKeywords:    [params.category, params.city, "venue booking", "event space", "Citiviser"],
      score:          70,
    };
  }
}

export async function moderateReview(review: { title: string; body: string }): Promise<{ approved: boolean; reason: string }> {
  const prompt = `Moderate this venue review for Citiviser. Approve if genuine, helpful, not spam/hateful.
Title: ${review.title}
Body: ${review.body}
Respond ONLY with JSON: {"approved": true, "reason": "one sentence"}`;

  const response = await groq.chat.completions.create({
    model:       MODEL_FAST,
    max_tokens:  100,
    temperature: 0.1,
    messages:    [{ role: "user", content: prompt }],
  });

  try {
    const raw = response.choices[0]?.message?.content?.trim() ?? "";
    return JSON.parse(raw.replace(/```json|```/gi, "").trim());
  } catch {
    return { approved: true, reason: "Review approved." };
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
      description: "Search for available venues on Citiviser",
      parameters: {
        type: "object",
        required: ["city"],
        properties: {
          city: { type: "string" },
          category: { type: "string" },
          maxGuests: { type: "number" },
          maxBudget: { type: "number" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_booking_help",
      description: "Explain the Citiviser booking process",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "negotiate_price",
      description: "Negotiate a discount or better price for a venue on behalf of the user",
      parameters: {
        type: "object",
        required: ["venueName", "basePrice", "userOffer", "daysUntilEvent"],
        properties: {
          venueName: { type: "string", description: "Name of the venue" },
          basePrice: { type: "number", description: "The original price of the venue in INR" },
          userOffer: { type: "number", description: "The amount the user wants to pay in INR" },
          daysUntilEvent: { type: "number", description: "Estimated days until the event" }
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
  const system = systemPrompt ?? `You are Citi, the helpful AI assistant for Citiviser. Use tools to assist the user.`;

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
}

// ═══════════════════════════════════════════════════════════════════════════════
// 3. RAG — Venue Context-Aware Q&A
// ═══════════════════════════════════════════════════════════════════════════════

export interface VenueContext {
  id: string; propertyName: string; category: string; city: string; price: number; capacity: number; amenities: string[]; description: string; rating: number; bookingCount: number; slug: string;
}

export async function venueRAGAnswer(params: { question: string; venues: VenueContext[]; city?: string; }) {
  if (!params.venues.length) return { answer: "No venues match criteria.", suggestedVenues: [] };

  const context = params.venues.map((v, i) =>
    `[${i + 1}] ${v.propertyName} | ₹${v.price}/day | ${v.capacity} guests\nDesc: ${v.description.slice(0, 150)}`
  ).join("\n\n");

  const response = await groq.chat.completions.create({
    model:       MODEL_SMART,
    max_tokens:  500,
    temperature: 0.3,
    messages: [
      { role: "system", content: `Answer using ONLY this context. Return JSON: {"answer":"...", "suggestedVenueNumbers":[1]}` },
      { role: "user", content: `CONTEXT:\n${context}\n\nQUESTION: ${params.question}` },
    ],
  });

  try {
    const raw = response.choices[0]?.message?.content?.trim() ?? "";
    const parsed = JSON.parse(raw.replace(/```json|```/gi, "").trim());
    return {
      answer: parsed.answer,
      suggestedVenues: (parsed.suggestedVenueNumbers || []).map((n: number) => params.venues[n - 1]).filter(Boolean),
    };
  } catch {
    return { answer: "Here are some options.", suggestedVenues: params.venues.slice(0, 3) };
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
  [key: string]: any; // Allows flexibility for the UI component
}

export async function analyzeVenueImage(imageUrl: string): Promise<ImageAnalysisResult> {
  try {
    const response = await groq.chat.completions.create({
      model:       MODEL_VISION,
      max_tokens:  400,
      temperature: 0.1,
      messages: [{
        role: "user",
        content: [
          { type: "image_url", image_url: { url: imageUrl } },
          { type: "text", text: `Analyze this image for a venue listing. Return JSON: {"isVenue":true, "qualityScore":85, "issues":[], "suggestions":[], "approved":true, "summary":"..."}` },
        ] as any,
      }],
    });
    const raw = response.choices[0]?.message?.content?.trim() ?? "";
    return JSON.parse(raw.replace(/```json|```/gi, "").trim());
  } catch {
    return { isVenue: true, qualityScore: 60, issues: [], suggestions: ["Improve lighting"], approved: true, summary: "Accepted." };
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// 5. AGENTIC — Autonomous Venue Finder
// ═══════════════════════════════════════════════════════════════════════════════

export async function agentPlanSearch(userMessage: string) {
  const response = await groq.chat.completions.create({
    model:       MODEL_SMART,
    max_tokens:  300,
    temperature: 0.1,
    messages: [{ role: "user", content: `Extract search params for Citiviser. Return JSON: {"steps":[], "city":"", "category":"", "minCapacity":100, "maxBudget":100000, "eventType":""}. User: "${userMessage}"` }],
  });
  try {
    const raw = response.choices[0]?.message?.content?.trim() ?? "";
    return JSON.parse(raw.replace(/```json|```/gi, "").trim());
  } catch {
    return { steps: ["Search"], city: "", category: "", minCapacity: 50, maxBudget: 500000, eventType: "Event" };
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// 6. NEW FEATURE: Smart Negotiation Tool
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
  const prompt = `You are the AI negotiation agent for ${params.venueName} on Citiviser.
  
Rules for negotiation:
- Base Price: ₹${params.basePrice}
- User's Offer: ₹${params.userOffer}
- Days until event: ${params.daysUntilEvent}
- If the offer is >= 95% of base price, ACCEPT immediately.
- If the offer is between 85% and 94% AND daysUntilEvent is < 14 (urgency), ACCEPT.
- If the offer is between 80% and 94% but not urgent, make a COUNTER_OFFER splitting the difference.
- If the offer is < 80%, REJECT politely but state the minimum acceptable price.

Respond ONLY with this JSON (no markdown):
{
  "status": "accepted" | "counter_offer" | "rejected",
  "finalPrice": 45000,
  "message": "Friendly 1-2 sentence message to the user explaining the decision"
}`;

  const response = await groq.chat.completions.create({
    model:       MODEL_FAST,
    max_tokens:  150,
    temperature: 0.1,
    messages:    [{ role: "user", content: prompt }],
  });

  const raw     = response.choices[0]?.message?.content?.trim() ?? "";
  const cleaned = raw.replace(/```json|```/gi, "").trim();

  try {
    return JSON.parse(cleaned) as NegotiationResult;
  } catch {
    return {
      status: "counter_offer",
      finalPrice: params.basePrice,
      message: "We are unable to automatically process that offer right now, but our standard rate applies."
    };
  }
}

export interface AgentPlan {
  steps: string[];
  city: string;
  category: string;
  minCapacity: number;
  maxBudget: number;
  eventType: string;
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
      summary: "No venues found matching your criteria. Try adjusting your city or budget.",
      nextStep: "Browse all venues →",
    };
  }

  const venueList = venues.map((v, i) =>
    `[${i}] id:${v.id} slug:${v.slug} | ${v.propertyName} | ${v.category} ${v.city} | ₹${v.price}/day | ${v.capacity} guests | Rating:${v.rating} | Bookings:${v.bookingCount}`
  ).join("\n");

  const response = await groq.chat.completions.create({
    model: "llama-3.3-70b-versatile",
    max_tokens: 600,
    temperature: 0.2,
    messages: [
      {
        role: "system",
        content: `You are an autonomous venue recommendation agent for Citiviser. Rank venues to best match the user's requirements. Rank by: capacity fit > price fit > rating > booking count. Explain your reasoning briefly. Respond ONLY with JSON.`
      },
      {
        role: "user",
        content: `Event: ${plan.eventType} for ${plan.minCapacity}+ guests\nBudget: ₹${plan.maxBudget}/day max\nCity: ${plan.city || "any"}\nType: ${plan.category || "any"}\n\nAvailable venues:\n${venueList}\n\nPick top 3, return ONLY JSON:\n{\n  "recommendations": [\n    {\n      "venueIndex": 0,\n      "reasoning": "Best fit because...",\n      "priceNote": "Within budget at ₹X/day"\n    }\n  ],\n  "summary": "2-sentence summary of recommendations",\n  "nextStep": "Book the top pick before the date fills up"\n}`
      }
    ]
  });

  try {
    const raw = response.choices[0]?.message?.content?.trim() ?? "";
    const parsed = JSON.parse(raw.replace(/```json|```/gi, "").trim());

    const recs: AgentRecommendation[] = (parsed.recommendations ?? [])
      .filter((r: any) => r.venueIndex >= 0 && r.venueIndex < venues.length)
      .map((r: any, rank: number) => {
        const v = venues[r.venueIndex];
        return {
          venueId: v.id,
          name: v.propertyName,
          slug: v.slug,
          reasoning: r.reasoning,
          rank: rank + 1,
          priceNote: r.priceNote,
        };
      });

    return {
      plan,
      recommendations: recs,
      summary: parsed.summary ?? "",
      nextStep: parsed.nextStep ?? "View and book your preferred venue",
    };
  } catch {
    return {
      plan,
      recommendations: venues.slice(0, 3).map((v, i) => ({
        venueId: v.id,
        name: v.propertyName,
        slug: v.slug,
        reasoning: `Verified ${v.category} with ${v.capacity} guest capacity.`,
        rank: i + 1,
        priceNote: `₹${v.price}/day`,
      })),
      summary: `Found ${venues.length} venues matching your criteria.`,
      nextStep: "View and book your preferred venue",
    };
  }
}
