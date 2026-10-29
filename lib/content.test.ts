import { describe, it, expect } from "vitest";
import { isLikelyHtml } from "./content";

describe("isLikelyHtml", () => {
  // The actual reported bug: the old regex (/<[a-z][\s\S]*>/i) matched ANY
  // "<" followed by a lowercase letter anywhere in a string, with anything
  // at all in between. A stray comparison symbol anywhere in a long
  // AI-generated article would false-positive-match, routing the entire
  // body through dangerouslySetInnerHTML as raw text -- every #, ##, and
  // **bold** in the whole article showing as literal, unparsed characters
  // instead of headings and bold text.
  it("does NOT flag markdown content containing a stray '<' as HTML (the exact reported bug)", () => {
    const body = "# Introduction\nRevenue growth is <10% higher in this segment.\n\n## Section Two\nMore **bold** content here.";
    expect(isLikelyHtml(body)).toBe(false);
  });

  it("does not flag plain markdown with headings and bold text as HTML", () => {
    const body = "# Kanpur Farmhouses\n\nKanpur is known for **rich history**.\n\n## Why Choose a Farmhouse\nA serene escape.";
    expect(isLikelyHtml(body)).toBe(false);
  });

  it("does not flag markdown containing a comparison operator mid-sentence", () => {
    const body = "Prices range from ₹5,000, and demand is <2x what it was last year.";
    expect(isLikelyHtml(body)).toBe(false);
  });

  it("DOES flag genuine HTML block content", () => {
    expect(isLikelyHtml("<p>This is a paragraph.</p>")).toBe(true);
    expect(isLikelyHtml("<div><h2>A heading</h2></div>")).toBe(true);
    expect(isLikelyHtml("<ul><li>Item one</li></ul>")).toBe(true);
    expect(isLikelyHtml('<img src="photo.jpg" />')).toBe(true);
  });

  it("keeps Markdown rendering when an HTML-looking example appears later in the article", () => {
    const body = "# Guide\\n\\nThe following is a literal HTML example: <p>not a complete HTML document.";
    expect(isLikelyHtml(body)).toBe(false);
  });

  it("handles an empty or undefined body without throwing", () => {
    expect(isLikelyHtml("")).toBe(false);
  });
});
