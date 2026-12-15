import { describe, it, expect } from "vitest";
import { existsSync } from "node:fs";
import path from "node:path";
import {
  isAllowedImageUrl,
  resolveCover,
  resolveJournalCategory,
  JOURNAL_CATEGORIES,
  JOURNAL_PLACEHOLDER_VARIANTS,
} from "./cover";

const GENUINE = "https://res.cloudinary.com/dxkbnsc8e/image/upload/v1774363073/kclauf4urhzgpuwn717a.png";
const DEMO = "https://res.cloudinary.com/dxkbnsc8e/image/upload/samples/chair-and-coffee-table.jpg";

describe("Journal cover integrity", () => {
  it("rejects Cloudinary sample assets", () => {
    expect(isAllowedImageUrl(DEMO)).toBe(false);
    expect(isAllowedImageUrl("https://res.cloudinary.com/dxkbnsc8e/image/upload/cld-sample-4.jpg")).toBe(false);
  });

  it("accepts a valid HTTPS Cloudinary asset on the trusted host", () => {
    expect(isAllowedImageUrl(GENUINE)).toBe(true);
  });

  it("rejects HTTP image URLs", () => {
    expect(isAllowedImageUrl("http://res.cloudinary.com/dxkbnsc8e/image/upload/v1/real.png")).toBe(false);
  });

  it("rejects untrusted hosts", () => {
    expect(isAllowedImageUrl("https://evil.example.test/cover.png")).toBe(false);
    expect(isAllowedImageUrl("https://res.cloudinary.com.evil.example/cover.png")).toBe(false);
  });

  it("preserves the verified slug-to-genuine-cover mapping", () => {
    expect(resolveCover(DEMO, "Venue Guide", "citiviser-png-transition-advisory")).toBe(GENUINE);
  });

  it("falls back to an on-site honest placeholder for demo covers", () => {
    const out = resolveCover(DEMO, "Wedding Tips", "wedding-venue-checklist", "Wedding venue checklist");
    expect(out).toMatch(/^\/journal\/wedding-tips-\d\.png$/);
    expect(out).not.toContain("/samples/");
  });

  it("supports all seven categories with existing local placeholder files", () => {
    const outputs = JOURNAL_CATEGORIES.map((category) =>
      resolveCover(DEMO, category, `${category.toLowerCase().replace(/[^a-z]+/g, "-")}-slug`, category),
    );
    for (const output of outputs) {
      expect(output).toMatch(/^\/journal\/[a-z-]+-\d\.png$/);
      expect(existsSync(path.join(process.cwd(), "public", output))).toBe(true);
    }
  });

  it("handles NULL and unexpected categories safely", () => {
    expect(resolveJournalCategory(null, "no-category-slug", "General note")).toBe("Journal");
    expect(resolveJournalCategory("Unexpected Category", "a-slug", "A title")).toBe("Journal");
    const out = resolveCover(DEMO, null, "plain-unknown-slug", "Plain unknown title");
    expect(out).toMatch(/^\/journal\/journal-\d\.png$/);
    expect(existsSync(path.join(process.cwd(), "public", out))).toBe(true);
  });

  it("infers a safe placeholder category from slug/title for NULL categories", () => {
    expect(resolveJournalCategory(null, "delhi-wedding-venues", "Delhi wedding venues")).toBe("Wedding Tips");
    expect(resolveJournalCategory(null, "corporate-conference-guide", "Corporate conference guide")).toBe("Corporate Events");
  });

  it("is deterministic for the same article", () => {
    const first = resolveCover(DEMO, null, "same-slug", "Same title");
    const second = resolveCover(DEMO, null, "same-slug", "Same title");
    expect(first).toBe(second);
  });

  it("does not map every article to one generic placeholder", () => {
    const slugs = Array.from({ length: 23 }, (_, i) => `article-${i}-venue-guide`);
    const outputs = new Set(slugs.map((slug) => resolveCover(DEMO, null, slug, "Venue guide")));
    expect(outputs.size).toBeGreaterThan(1);
    expect(outputs.size).toBeLessThanOrEqual(JOURNAL_PLACEHOLDER_VARIANTS);
  });

  it("does not reuse a Cloudinary sample URL for any article", () => {
    for (let i = 0; i < 24; i += 1) {
      const out = resolveCover(DEMO, null, `fixture-${i}`, `Fixture article ${i}`);
      expect(out).not.toContain("/samples/");
      expect(out).not.toContain("cld-sample");
    }
  });
});
