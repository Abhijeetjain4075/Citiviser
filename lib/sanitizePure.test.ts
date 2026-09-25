import { describe, it, expect } from "vitest";
import { sanitizePure } from "./sanitizePure";

describe("sanitizePure", () => {
  it("strips script with content", () => {
    expect(sanitizePure('<p>hi</p><script>alert(1)</script>')).toBe("<p>hi</p>");
  });
  it("strips event handlers but keeps tag", () => {
    expect(sanitizePure('<img src="https://images.unsplash.com/a.jpg" onerror="x()">')).toBe(
      '<img src="https://images.unsplash.com/a.jpg" />'
    );
  });
  it("drops javascript: hrefs", () => {
    expect(sanitizePure('<a href="javascript:alert(1)">x</a>')).toBe('<a rel="noopener noreferrer">x</a>');
  });
  it("keeps https links with opener guard", () => {
    expect(sanitizePure('<a href="https://example.com">x</a>')).toContain('rel="noopener noreferrer"');
  });
  it("never throws on garbage", () => {
    expect(sanitizePure("<div><p>unclosed")).toContain("unclosed");
    expect(sanitizePure(null)).toBe("");
    expect(sanitizePure(undefined)).toBe("");
    expect(sanitizePure(123 as any)).toBe("");
  });
});
