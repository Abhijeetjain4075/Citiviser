// lib/groq.ts — Groq AI helper (server-only)
import Groq from "groq-sdk";
import type { BlogAIResult, VenueAIResult } from "@/types";

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

// ── BLOG VERIFICATION ────────────────────────────────────────────────────────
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
    model:       "llama-3.1-8b-instant",
    max_tokens:  600,
    temperature: 0.1,
    messages:    [{ role: "user", content: prompt }],
  });

  const raw     = response.choices[0]?.message?.content?.trim() ?? "";
  const cleaned = raw.replace(/```json|```/gi, "").trim();

  try {
    return JSON.parse(cleaned) as BlogAIResult;
  } catch {
    // Fallback if JSON is malformed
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

// ── VENUE DESCRIPTION ENHANCEMENT ────────────────────────────────────────────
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
    model:       "llama-3.1-8b-instant",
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

// ── REVIEW MODERATION ─────────────────────────────────────────────────────────
export async function moderateReview(review: { title: string; body: string }): Promise<{ approved: boolean; reason: string }> {
  const prompt = `Moderate this venue review for Citiviser. Approve if genuine, helpful, not spam/hateful.
Title: ${review.title}
Body: ${review.body}
Respond ONLY with JSON: {"approved": true, "reason": "one sentence"}`;

  const response = await groq.chat.completions.create({
    model:       "llama-3.1-8b-instant",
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
