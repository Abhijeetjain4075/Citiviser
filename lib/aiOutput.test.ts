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


import {
  parseAgentPlan,
  parseAgentRankOutput,
  parseAssistantToolCall,
  parseScrapedVenueAIResult,
  parseVendorModerationResult,
  parseVendorOutreachMessage,
  parseVenueRagOutput,
} from "@/lib/aiOutput";

describe("assistant tool and search output validation", () => {
  it("accepts only the tools declared to Groq", () => {
    expect(parseAssistantToolCall("get_booking_help", "{}")).toMatchObject({
      name: "get_booking_help",
      args: {},
    });
    expect(() => parseAssistantToolCall("delete_user", "{}")).toThrow();
  });

  it("rejects unknown fields, oversized arguments and malformed tool arguments", () => {
    expect(() => parseAssistantToolCall("search_venues", JSON.stringify({
      city: "Delhi",
      ownerUid: "victim",
    }))).toThrow();
    expect(() => parseAssistantToolCall("search_venues", "x".repeat(9_000))).toThrow();
    expect(() => parseAssistantToolCall("suggest_price", "{not-json")).toThrow();
  });

  it("bounds search city, capacity and budget before the database query", () => {
    expect(parseAssistantToolCall("search_venues", JSON.stringify({
      city: "Delhi",
      maxGuests: 100,
      maxBudget: 50_000,
    })).name).toBe("search_venues");
    expect(() => parseAssistantToolCall("search_venues", JSON.stringify({
      city: "Delhi",
      maxGuests: 100_001,
    }))).toThrow();
  });

  it("rejects malformed RAG responses and out-of-range venue indices", () => {
    expect(parseVenueRagOutput({
      answer: "Confirm the exact availability with the host.",
      suggestedVenueNumbers: [1, 2],
    }, 2).suggestedVenueNumbers).toEqual([1, 2]);
    expect(() => parseVenueRagOutput({
      answer: "A useful answer",
      suggestedVenueNumbers: [3],
    }, 2)).toThrow();
    expect(() => parseVenueRagOutput({
      answer: "A useful answer",
      suggestedVenueNumbers: [1],
      verified: true,
    }, 2)).toThrow();
  });

  it("constrains agent search plans to bounded, typed values", () => {
    expect(parseAgentPlan({
      steps: ["Filter city", "Match capacity"],
      city: "Delhi",
      category: "Banquet Hall",
      minCapacity: 100,
      maxBudget: 200_000,
      eventType: "Wedding",
    }).minCapacity).toBe(100);
    expect(() => parseAgentPlan({
      steps: ["Filter city"],
      city: "Delhi",
      category: "",
      minCapacity: -1,
      maxBudget: 200_000,
      eventType: "Wedding",
    })).toThrow();
  });

  it("rejects invalid model ranking indexes instead of indexing outside supplied results", () => {
    expect(parseAgentRankOutput({ recommendations: [{ venueIndex: 0 }] }, 1).recommendations).toHaveLength(1);
    expect(() => parseAgentRankOutput({ recommendations: [{ venueIndex: 8 }] }, 1)).toThrow();
    expect(() => parseAgentRankOutput({ recommendations: [{ venueIndex: "0" }] }, 1)).toThrow();
  });
});

describe("ingestion and outreach model output validation", () => {
  it("cannot approve a scraped prospect", () => {
    expect(parseScrapedVenueAIResult({
      approved: false,
      refinedName: "Garden Banquet",
      inferredCapacity: "Contact host for capacity",
      aiDescription: "",
      seoTitle: "Garden Banquet",
      seoDescription: "Listing information; details require host confirmation.",
      spatialVibe: "",
      capacityTier: "",
      idealFor: [],
    }).approved).toBe(false);
    expect(() => parseScrapedVenueAIResult({
      approved: true,
      refinedName: "Garden Banquet",
      inferredCapacity: "300",
      aiDescription: "A verified property",
      seoTitle: "Garden Banquet",
      seoDescription: "Verified",
      spatialVibe: "",
      capacityTier: "Grand (200+)",
      idealFor: [],
    })).toThrow();
  });

  it("requires manual review for vendor submission output", () => {
    expect(parseVendorModerationResult({
      approved: false,
      spamDetected: false,
      cleanedName: "Garden Banquet",
      cleanedDescription: "Host-submitted text awaiting human review.",
      reason: "Content triage only; ownership is not verified.",
    }).approved).toBe(false);
    expect(() => parseVendorModerationResult({
      approved: true,
      spamDetected: false,
      cleanedName: "Garden Banquet",
      cleanedDescription: "Content triage",
      reason: "Passed",
    })).toThrow();
  });

  it("bounds outbound vendor WhatsApp messages", () => {
    expect(parseVendorOutreachMessage({
      message: "Hello. You may request to claim this public listing; ownership and publication are reviewed.",
    }).message.length).toBeGreaterThan(20);
    expect(() => parseVendorOutreachMessage({ message: "Hi" })).toThrow();
  });
});
