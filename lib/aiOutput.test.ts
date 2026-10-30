import { describe, expect, it } from "vitest";
import {
  parseBlogAIResult,
  parseReviewModerationResult,
  parseVenueAIResult,
} from "@/lib/aiOutput";

describe("AI output validation", () => {
  it("accepts a complete blog review with bounded scores", () => {
    expect(parseBlogAIResult({
      approved: true,
      reason: "Content is relevant and ready for human review.",
      improvedExcerpt: "A concise article excerpt.",
      seoTitle: "Venue planning guide",
      seoKeywords: ["venue planning", "New Delhi"],
      scores: { seo: 80, aeo: 75, geo: 70, eeat: 85, readability: 90, overall: 80 },
    }).approved).toBe(true);
  });

  it("rejects malformed blog decisions and model-injected fields", () => {
    expect(() => parseBlogAIResult({
      approved: "true",
      reason: "looks good",
      improvedExcerpt: "excerpt",
      seoTitle: "title",
      seoKeywords: [],
    })).toThrow();
    expect(() => parseBlogAIResult({
      approved: true,
      reason: "looks good",
      improvedExcerpt: "excerpt",
      seoTitle: "title",
      seoKeywords: [],
      isVerified: true,
    })).toThrow();
  });

  it("rejects scores outside the documented range", () => {
    expect(() => parseBlogAIResult({
      approved: true,
      reason: "looks good",
      improvedExcerpt: "excerpt",
      seoTitle: "title",
      seoKeywords: [],
      scores: { seo: 120, aeo: 1, geo: 1, eeat: 1, readability: 1, overall: 1 },
    })).toThrow();
  });

  it("accepts an editorial listing result but not unbounded metadata", () => {
    expect(parseVenueAIResult({
      approved: true,
      reason: "Copy reviewed only; no property verification performed.",
      aiDescription: "Supplied facts were rewritten without adding claims.",
      score: 75,
    }).approved).toBe(true);
    expect(() => parseVenueAIResult({
      approved: true,
      reason: "Copy reviewed",
      verified: true,
    })).toThrow();
    expect(() => parseVenueAIResult({
      approved: true,
      reason: "Copy reviewed",
      score: 1000,
    })).toThrow();
  });

  it("requires a boolean moderation decision and bounded reason", () => {
    expect(parseReviewModerationResult({
      approved: false,
      reason: "Manual review is required.",
    }).approved).toBe(false);
    expect(() => parseReviewModerationResult({
      approved: "yes",
      reason: "OK",
    })).toThrow();
  });
});
