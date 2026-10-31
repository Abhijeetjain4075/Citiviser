import { describe, expect, it } from "vitest";
import { BLOG_PAGE_SIZE, MAX_BLOG_PAGE, buildBlogPageHref, parseBlogPage } from "./blogPagination";

describe("blog archive pagination", () => {
  it("uses a bounded 24-article page size", () => {
    expect(BLOG_PAGE_SIZE).toBe(24);
  });

  it.each([undefined, "", "0", "-1", "1.5", "abc", "9007199254740992"])(
    "defaults invalid page query %s to page one",
    (value) => expect(parseBlogPage(value)).toBe(1),
  );

  it("accepts valid positive pages and caps extreme offsets", () => {
    expect(parseBlogPage("2")).toBe(2);
    expect(parseBlogPage("10001")).toBe(MAX_BLOG_PAGE);
  });

  it("preserves the category when moving through the archive", () => {
    expect(buildBlogPageHref("Travel & Stays", 2))
      .toBe("/blog?category=Travel+%26+Stays&page=2");
    expect(buildBlogPageHref("All", 1)).toBe("/blog");
    expect(buildBlogPageHref(undefined, 1)).toBe("/blog");
  });
});
