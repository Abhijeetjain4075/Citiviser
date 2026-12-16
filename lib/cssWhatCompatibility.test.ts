import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { load } from "cheerio";

/**
 * F-052: css-what is overridden to 8.1.0 to clear GHSA advisories while
 * cheerio-select/css-select still declare a v6 range. These tests exercise the
 * actual consumer (cheerio) on the overridden resolution so compatibility is
 * demonstrated, not assumed.
 */
const HTML = `
  <main id="root" class="page venue-list" data-city="Jaipur">
    <section class="card featured" data-id="a1">
      <h2 class="title">Royal <em>Banquet</em></h2>
      <a class="link primary" href="https://example.test/a" target="_blank">A</a>
      <span class="tag" data-kind="lawn">Lawn</span>
    </section>
    <section class="card" data-id="b2">
      <h2 class="title">Sunset Lawn</h2>
      <a class="link" href="/b">B</a>
      <ul class="meta"><li>one</li><li class="x">two</li><li>three</li></ul>
    </section>
    <section class="card" data-id="c3">
      <h2 class="title">Heritage Resort</h2>
      <input type="text" name="city" value="Mumbai" disabled />
      <p lang="en-IN">English</p>
      <p lang="fr">French</p>
    </section>
  </main>
`;

function texts(selector: string): string[] {
  const $ = load(HTML);
  return $(selector).map((_, el) => $(el).text().replace(/\s+/g, " ").trim()).get();
}

describe("css-what 8.1.0 override compatibility through cheerio", () => {
  it("resolves the installed css-what to the security override", () => {
    const pkg = JSON.parse(
      readFileSync(new URL("../node_modules/css-what/package.json", import.meta.url), "utf8"),
    ) as { version: string };
    expect(pkg.version).toBe("8.1.0");
  });

  it("supports tag, id, class, attribute and combinator selectors", () => {
    expect(texts("section.card")).toEqual([
      "Royal Banquet A Lawn",
      "Sunset Lawn B onetwothree",
      "Heritage Resort English French",
    ]);
    expect(texts("#root > section.featured h2.title em")).toEqual(["Banquet"]);
    expect(texts("a[href^='https://'][target='_blank']")).toEqual(["A"]);
    expect(texts("li.x + li")).toEqual(["three"]);
    expect(texts("li.x ~ li")).toEqual(["three"]);
    expect(texts("section[data-id='b2'] a[href='/b']")).toEqual(["B"]);
  });

  it("supports attribute operators, case and language pseudo-classes", () => {
    expect(texts("main[data-city='Jaipur'] > section.card")).toHaveLength(3);
    expect(texts("section[data-id='a1']")).toEqual(["Royal Banquet A Lawn"]);
    expect(texts("p[lang|='en']")).toEqual(["English"]);
    expect(texts("input:disabled")).toEqual([""]);
    expect(texts("input[name='city'][value='Mumbai']")).toEqual([""]);
  });

  it("supports structural, negation, has, and contains pseudo-classes", () => {
    expect(texts("section:first-child h2.title")).toEqual(["Royal Banquet"]);
    expect(texts("section:nth-child(2) h2.title")).toEqual(["Sunset Lawn"]);
    expect(texts("li:not(.x)")).toEqual(["one", "three"]);
    expect(texts("section:has(> ul.meta) h2.title")).toEqual(["Sunset Lawn"]);
    expect(texts("h2.title:contains('Sunset')")).toEqual(["Sunset Lawn"]);
  });

  it("handles namespaces and escaped identifiers without crashing", () => {
    const $ = load('<div xmlns:svg="http://www.w3.org/2000/svg"><svg:circle class="dot" r="2"></svg:circle><div class="a.b" id="x:y"></div></div>');
    expect($("svg\\:circle.dot").length).toBe(1);
    expect($(".a\\.b").length).toBe(1);
    expect($("#x\\:y").length).toBe(1);
  });

  it("rejects malformed selectors with an error instead of mis-matching", () => {
    const $ = load(HTML);
    // css-select/css-what throws on syntax errors; verify the override keeps
    // that behavior rather than silently mis-matching.
    for (const bad of ["section[data-id=", "li:nth-child(", ":not(", "a["]) {
      expect(() => $(bad)).toThrow();
    }
    // Empty selectors are defined by cheerio to match nothing.
    expect($("").length).toBe(0);
  });

  it("handles large and deeply nested selections deterministically", () => {
    const rows = Array.from({ length: 200 }, (_, i) => `<li class="row" data-i="${i}">${i}</li>`).join("");
    const $ = load(`<ul>${rows}</ul>`);
    expect($("li.row[data-i='150']").text()).toBe("150");
    expect($("li.row:gt(197)").length).toBe(2);
    expect($("li.row").length).toBe(200);
  });
});
