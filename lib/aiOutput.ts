import { z } from "zod";

const ScoreSchema = z.number().finite().min(0).max(100);

export const BlogAIResultSchema = z.object({
  approved: z.boolean(),
  reason: z.string().trim().min(1).max(500),
  improvedExcerpt: z.string().max(300),
  seoTitle: z.string().max(120),
  seoKeywords: z.array(z.string().trim().min(1).max(100)).max(20),
  scores: z.object({
    seo: ScoreSchema,
    aeo: ScoreSchema,
    geo: ScoreSchema,
    eeat: ScoreSchema,
    readability: ScoreSchema,
    overall: ScoreSchema,
  }).strict().optional(),
}).strict();

export const VenueAIResultSchema = z.object({
  approved: z.boolean(),
  reason: z.string().trim().min(1).max(500),
  aiDescription: z.string().max(5000).optional(),
  seoTitle: z.string().max(120).optional(),
  seoDescription: z.string().max(300).optional(),
  seoKeywords: z.array(z.string().trim().min(1).max(100)).max(20).optional(),
  score: ScoreSchema.optional(),
}).strict();

export const ReviewModerationResultSchema = z.object({
  approved: z.boolean(),
  reason: z.string().trim().min(1).max(500),
}).strict();

export function parseBlogAIResult(value: unknown) {
  return BlogAIResultSchema.parse(value);
}

export function parseVenueAIResult(value: unknown) {
  return VenueAIResultSchema.parse(value);
}

export function parseReviewModerationResult(value: unknown) {
  return ReviewModerationResultSchema.parse(value);
}

export const AssistantToolNameSchema = z.enum([
  "search_venues",
  "get_booking_help",
  "suggest_price",
]);

const AssistantSearchArgsSchema = z.object({
  city: z.string().trim().max(100).optional(),
  category: z.string().trim().max(80).optional(),
  maxGuests: z.number().int().min(0).max(100_000).optional(),
  maxBudget: z.number().finite().min(0).max(9_999_999_999.99).optional(),
  budgetUnit: z.enum(["per_event", "per_day", "per_night"]).optional(),
}).strict();

const AssistantBookingHelpArgsSchema = z.object({}).strict();

const AssistantSuggestPriceArgsSchema = z.object({
  venueName: z.string().trim().min(1).max(120),
  basePrice: z.number().finite().gt(0).max(100_000_000),
  userOffer: z.number().finite().gt(0).max(100_000_000),
}).strict();

export function parseAssistantToolCall(name: unknown, argumentsText: unknown) {
  const parsedName = AssistantToolNameSchema.parse(name);
  if (typeof argumentsText !== "string" || argumentsText.length > 8_192) {
    throw new Error("Invalid or oversized assistant tool arguments.");
  }
  const rawArgs: unknown = JSON.parse(argumentsText);
  let args: unknown;
  switch (parsedName) {
    case "search_venues":
      args = AssistantSearchArgsSchema.parse(rawArgs);
      break;
    case "get_booking_help":
      args = AssistantBookingHelpArgsSchema.parse(rawArgs);
      break;
    case "suggest_price":
      args = AssistantSuggestPriceArgsSchema.parse(rawArgs);
      break;
  }
  return { name: parsedName, args };
}

export const VenueRagOutputSchema = z.object({
  answer: z.string().trim().min(1).max(4_000),
  suggestedVenueNumbers: z.array(z.number().int().min(1)).max(3),
}).strict();

export function parseVenueRagOutput(value: unknown, venueCount: number) {
  const parsed = VenueRagOutputSchema.parse(value);
  if (parsed.suggestedVenueNumbers.some((number) => number > venueCount)) {
    throw new Error("RAG output referenced an unknown venue index.");
  }
  return parsed;
}

export const AgentPlanSchema = z.object({
  steps: z.array(z.string().trim().min(1).max(120)).min(1).max(8),
  city: z.string().trim().max(100),
  category: z.string().trim().max(80),
  minCapacity: z.number().int().min(0).max(100_000),
  maxBudget: z.number().finite().min(0).max(9_999_999_999.99),
  budgetUnit: z.enum(["per_event", "per_day", "per_night"]).optional(),
  eventType: z.string().trim().min(1).max(60),
}).strict();

export function parseAgentPlan(value: unknown) {
  return AgentPlanSchema.parse(value);
}

export const AgentRankOutputSchema = z.object({
  recommendations: z.array(z.object({
    venueIndex: z.number().int().min(0),
  }).strict()).max(3),
}).strict();

export function parseAgentRankOutput(value: unknown, venueCount: number) {
  const parsed = AgentRankOutputSchema.parse(value);
  if (parsed.recommendations.some((item) => item.venueIndex >= venueCount)) {
    throw new Error("Agent ranking referenced an unknown venue index.");
  }
  return parsed;
}

export const ScrapedVenueAIResultSchema = z.object({
  approved: z.literal(false),
  refinedName: z.string().trim().min(1).max(160),
  inferredCapacity: z.string().max(120),
  aiDescription: z.string().max(5_000),
  seoTitle: z.string().max(120),
  seoDescription: z.string().max(300),
  spatialVibe: z.string().max(1_000),
  capacityTier: z.union([
    z.enum(["Intimate (Up to 50)", "Mid-Size (50-200)", "Grand (200+)"]),
    z.literal(""),
  ]),
  idealFor: z.array(z.string().trim().min(1).max(80)).max(8),
}).strict();

export const VendorModerationResultSchema = z.object({
  approved: z.literal(false),
  spamDetected: z.boolean(),
  cleanedName: z.string().trim().min(1).max(160),
  cleanedDescription: z.string().max(5_000),
  reason: z.string().trim().min(1).max(500),
}).strict();

export const VendorOutreachMessageSchema = z.object({
  message: z.string().trim().min(20).max(600),
}).strict();

export function parseScrapedVenueAIResult(value: unknown) {
  return ScrapedVenueAIResultSchema.parse(value);
}

export function parseVendorModerationResult(value: unknown) {
  return VendorModerationResultSchema.parse(value);
}

export function parseVendorOutreachMessage(value: unknown) {
  return VendorOutreachMessageSchema.parse(value);
}

export const AUTO_BLOG_CATEGORIES = [
  "Venue Guide",
  "Wedding Tips",
  "Corporate Events",
  "Travel & Stays",
  "Host Guide",
  "Platform Updates",
  "City Spotlights",
] as const;

export type AutoBlogCategory = typeof AUTO_BLOG_CATEGORIES[number];

/** Map the venue SEO taxonomy to the separate editorial category enum. */
export function mapVenueTopicToBlogCategory(topic: string): AutoBlogCategory {
  const normalized = topic.toLowerCase();
  if (/conference|corporate|retreat/.test(normalized)) return "Corporate Events";
  if (/wedding|marriage|banquet/.test(normalized)) return "Wedding Tips";
  if (/resort|homestay|hotel|stay/.test(normalized)) return "Travel & Stays";
  if (/host/.test(normalized)) return "Host Guide";
  return "Venue Guide";
}

export const AutoBlogDraftSchema = z.object({
  title: z.string().trim().min(10).max(80),
  slug: z.string().trim().min(1).max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  excerpt: z.string().trim().min(30).max(160),
  body: z.string().trim().min(4_000).max(40_000).refine(
    (body) => body.split(/\\s+/).filter(Boolean).length >= 1_200,
    "Auto-generated article must contain at least 1,200 words.",
  ),
  category: z.enum(AUTO_BLOG_CATEGORIES),
  seoKeywords: z.array(z.string().trim().min(1).max(80)).min(3).max(15),
  imagePrompt: z.string().trim().min(3).max(120),
  imageAltText: z.string().trim().min(10).max(250),
}).strict();

export function parseAutoBlogDraft(value: unknown) {
  return AutoBlogDraftSchema.parse(value);
}
