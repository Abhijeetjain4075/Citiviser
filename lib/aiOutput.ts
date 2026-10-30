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
