import { describe, expect, it } from "vitest";
import { mapVenueTopicToBlogCategory, parseAutoBlogDraft } from "@/lib/aiOutput";

const validDraft = {
  title: "A Detailed Guide to Planning Event Venues",
  slug: "a-detailed-guide-to-planning-event-venues",
  excerpt: "A detailed guide to evaluating event venues, guest capacity, quotes, and host confirmations.",
  // 100 × 14 words = 1,400 words while staying below the schema's 40k character cap.
  body: Array.from({ length: 100 }, () => "Event venues need clear budgets, capacity limits, accessible routes, reliable quotes, and host confirmation.").join(" "),
  category: "Venue Guide",
  seoKeywords: ["event venues", "venue planning", "host quotes"],
  imagePrompt: "Luxury Indian event venue interior",
  imageAltText: "An elegant event venue interior photographed before guests arrive.",
};

describe("venue topic to editorial category mapping", () => {
  it.each([
    ["Banquet Hall", "Wedding Tips"],
    ["Marriage Garden", "Wedding Tips"],
    ["Conference Room", "Corporate Events"],
    ["Corporate Retreat", "Corporate Events"],
    ["Premium Resort", "Travel & Stays"],
    ["Luxury Homestay", "Travel & Stays"],
    ["5-Star Hotel", "Travel & Stays"],
    ["Farmhouse", "Venue Guide"],
    ["Party Lawn", "Venue Guide"],
  ])("maps %s to %s", (topic, expected) => {
    expect(mapVenueTopicToBlogCategory(topic)).toBe(expected);
  });
});

describe("automated blog draft schema", () => {
  it("accepts a complete long-form draft with a supported category", () => {
    const parsed = parseAutoBlogDraft(validDraft);
    expect(parsed.category).toBe("Venue Guide");
    expect(parsed.body.split(/\s+/).filter(Boolean).length).toBeGreaterThanOrEqual(1_200);
  });

  it("rejects short content even when the JSON shape is valid", () => {
    expect(() => parseAutoBlogDraft({ ...validDraft, body: "Too short ".repeat(500) })).toThrow();
  });

  it("rejects unsupported categories and injected fields", () => {
    expect(() => parseAutoBlogDraft({ ...validDraft, category: "Cryptocurrency" })).toThrow();
    expect(() => parseAutoBlogDraft({ ...validDraft, published: true })).toThrow();
  });

  it("rejects an invalid slug and oversized SEO metadata", () => {
    expect(() => parseAutoBlogDraft({ ...validDraft, slug: "../admin" })).toThrow();
    expect(() => parseAutoBlogDraft({ ...validDraft, seoKeywords: ["x".repeat(81), "venues", "events"] })).toThrow();
  });
});
