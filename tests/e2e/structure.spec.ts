import { test, expect, type Page } from "@playwright/test";

// Rendered document-structure gate for every public route.
//
// These six invariants were originally checked by hand during the audit and
// regress silently: a new card component can add a second <h1>, skip from h1 to
// h4, clone an id into the DOM, ship an icon-only button with no accessible
// name, drop an <img> alt, or introduce 10px copy. None of that breaks the
// build, lint or axe's serious/critical gate, and all of it hurts crawlers,
// screen readers and readability. This spec makes each one a CI failure.
//
// The audit runs in the browser against the *rendered* document, so it sees
// what a visitor and a crawler see — not the JSX source.

const PUBLIC_ROUTES = [
  "/",
  "/venues",
  "/blog",
  "/blog?category=Guides",
  "/announcements",
  "/about",
  "/contact",
  "/host",
  "/help-center",
  "/privacy",
  "/terms",
  "/delhi",
  "/noida",
];

type Finding = { target: string; detail: string };

type StructureAudit = {
  h1: string[];
  headingJumps: Finding[];
  duplicateIds: Finding[];
  unnamedControls: Finding[];
  imagesMissingAlt: Finding[];
  tinyText: Finding[];
};

declare global {
  interface Window {
    __structureAudit: () => StructureAudit;
  }
}

// Installed with addInitScript so it is present before hydration and can be
// called after load. Pure DOM reads: no mutations, no network.
function installAudit() {
  const MAX_TARGET_LENGTH = 160;

  const describe = (element: Element): string => {
    const tag = element.tagName.toLowerCase();
    const id = element.id ? `#${element.id}` : "";
    const className =
      typeof element.className === "string" && element.className.trim()
        ? `.${element.className.trim().split(/\s+/).slice(0, 2).join(".")}`
        : "";
    const text = (element.textContent || "").replace(/\s+/g, " ").trim().slice(0, 60);
    return `<${tag}${id}${className}>${text ? ` "${text}"` : ""}`.slice(0, MAX_TARGET_LENGTH);
  };

  const isRendered = (element: Element): boolean => {
    if (element.closest('[hidden],[inert],[aria-hidden="true"]')) return false;
    const style = getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden") return false;
    // sr-only text is intentionally off-screen; it must not count as a heading
    // in the document outline or as sub-11px text.
    if (typeof element.className === "string" && /(^|\s)sr-only(\s|$)/.test(element.className)) {
      return false;
    }
    return element.getClientRects().length > 0;
  };

  const accessibleName = (element: Element): string => {
    const ariaLabel = element.getAttribute("aria-label");
    if (ariaLabel && ariaLabel.trim()) return ariaLabel.trim();

    const labelledBy = element.getAttribute("aria-labelledby");
    if (labelledBy) {
      const text = labelledBy
        .split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent || "")
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      if (text) return text;
    }

    const ownText = (element.textContent || "").replace(/\s+/g, " ").trim();
    if (ownText) return ownText;

    // An icon-only link/button whose only content is an <img alt> or <svg> is
    // named by that image's alt text.
    const imageAlt = Array.from(element.querySelectorAll("img[alt]"))
      .map((image) => image.getAttribute("alt") || "")
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    if (imageAlt) return imageAlt;

    const title = element.getAttribute("title");
    if (title && title.trim()) return title.trim();

    if (element instanceof HTMLInputElement) {
      if (element.type === "submit" || element.type === "button" || element.type === "reset") {
        return (element.value || "").trim();
      }
      const labels = Array.from(element.labels || [])
        .map((label) => (label.textContent || "").replace(/\s+/g, " ").trim())
        .join(" ")
        .trim();
      if (labels) return labels;
      if ((element.placeholder || "").trim()) return element.placeholder.trim();
    }

    if (element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement) {
      const labels = Array.from(element.labels || [])
        .map((label) => (label.textContent || "").replace(/\s+/g, " ").trim())
        .join(" ")
        .trim();
      if (labels) return labels;
      if ((element.getAttribute("placeholder") || "").trim()) {
        return (element.getAttribute("placeholder") || "").trim();
      }
    }

    return "";
  };

  window.__structureAudit = () => {
    const result: StructureAudit = {
      h1: [],
      headingJumps: [],
      duplicateIds: [],
      unnamedControls: [],
      imagesMissingAlt: [],
      tinyText: [],
    };

    // 1. Exactly one visible, non-empty h1 is asserted by the caller; collect
    //    the text so a failure says what the page actually rendered.
    document.querySelectorAll("h1").forEach((heading) => {
      if (!isRendered(heading)) return;
      result.h1.push((heading.textContent || "").replace(/\s+/g, " ").trim());
    });

    // 2. Heading outline must not skip levels going down (h1 -> h3).
    let previousLevel = 0;
    document.querySelectorAll("h1,h2,h3,h4,h5,h6").forEach((heading) => {
      if (!isRendered(heading)) return;
      const level = Number(heading.tagName.slice(1));
      if (previousLevel > 0 && level > previousLevel + 1) {
        result.headingJumps.push({
          target: describe(heading),
          detail: `h${previousLevel} -> h${level}`,
        });
      }
      previousLevel = level;
    });

    // 3. ids are document-global: aria-labelledby, aria-controls, <label for>
    //    and anchor links all resolve to the first match, so a duplicate
    //    silently points assistive tech at the wrong element.
    const seenIds = new Set<string>();
    document.querySelectorAll("[id]").forEach((element) => {
      const id = element.id;
      if (!id) return;
      if (seenIds.has(id)) {
        result.duplicateIds.push({ target: `#${id}`, detail: describe(element) });
      }
      seenIds.add(id);
    });

    // 4. Every rendered interactive control needs an accessible name.
    const controls = document.querySelectorAll(
      'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="tab"], [role="checkbox"], [role="switch"], [role="menuitem"]',
    );
    controls.forEach((control) => {
      if (!isRendered(control)) return;
      // A disabled or tabindex=-1 control is still exposed to assistive tech.
      if (!accessibleName(control)) {
        result.unnamedControls.push({
          target: describe(control),
          detail: `${control.tagName.toLowerCase()}${control.getAttribute("type") ? `[type=${control.getAttribute("type")}]` : ""} has no accessible name`,
        });
      }
    });

    // 5. Images need an alt attribute. alt="" is valid (decorative), a missing
    //    attribute is not: the browser then invents the file name.
    document.querySelectorAll("img").forEach((image) => {
      if (!image.hasAttribute("alt")) {
        result.imagesMissingAlt.push({
          target: describe(image),
          detail: image.getAttribute("src")?.slice(0, 120) || "(no src)",
        });
      }
    });

    // 6. Body copy below 11px is unreadable on phones and on low-DPI screens.
    const textElements = document.querySelectorAll("body *");
    textElements.forEach((element) => {
      if (!isRendered(element)) return;
      if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|SVG|PATH)$/.test(element.tagName)) return;
      const hasOwnText = Array.from(element.childNodes).some(
        (node) => node.nodeType === Node.TEXT_NODE && (node.textContent || "").trim().length > 0,
      );
      if (!hasOwnText) return;
      const fontSize = Number.parseFloat(getComputedStyle(element).fontSize);
      if (Number.isFinite(fontSize) && fontSize < 11) {
        result.tinyText.push({
          target: describe(element),
          detail: `${fontSize}px`,
        });
      }
    });

    return result;
  };
}

async function auditStructure(page: Page): Promise<StructureAudit> {
  return page.evaluate(() => window.__structureAudit());
}

// Detail routes cannot be listed statically (slugs come from the database),
// but they are where the audit historically found the worst structure: every
// article body that opened with `#` rendered a second <h1>. Discover a few
// real detail pages from each index and run the same invariants on them.
test("content detail pages keep the same document structure", async ({ page }) => {
  await page.addInitScript(installAudit);

  const targets = new Set<string>();
  for (const index of ["/blog", "/venues"]) {
    const response = await page.goto(index, { waitUntil: "domcontentloaded" });
    expect(response?.status(), `${index} did not render`).toBeLessThan(400);
    const hrefs = await page
      .locator(index === "/blog" ? 'a[href^="/blog/"]' : 'a[href^="/venues/"]')
      .evaluateAll((links) => links.map((link) => link.getAttribute("href") || ""));
    hrefs
      .filter((href) => href !== "/blog/write" && href !== index && href.length > index.length + 1)
      .slice(0, 3)
      .forEach((href) => targets.add(href));
  }

  test.skip(targets.size === 0, "No published detail pages in this catalogue state");

  const failures: string[] = [];
  for (const path of targets) {
    const response = await page.goto(path, { waitUntil: "domcontentloaded" });
    if ((response?.status() ?? 500) >= 400) {
      failures.push(`${path}: status ${response?.status()}`);
      continue;
    }
    await page.locator("#main").waitFor({ state: "visible" });
    const audit = await auditStructure(page);

    if (audit.h1.length !== 1) failures.push(`${path}: ${audit.h1.length} visible h1 ${JSON.stringify(audit.h1)}`);
    for (const finding of audit.headingJumps) failures.push(`${path}: heading jump ${finding.detail} at ${finding.target}`);
    for (const finding of audit.duplicateIds) failures.push(`${path}: duplicate id ${finding.target} on ${finding.detail}`);
    for (const finding of audit.unnamedControls) failures.push(`${path}: ${finding.detail} in ${finding.target}`);
    for (const finding of audit.imagesMissingAlt) failures.push(`${path}: image without alt ${finding.detail}`);
    for (const finding of audit.tinyText) failures.push(`${path}: text ${finding.detail} in ${finding.target}`);
  }

  expect(failures, `${targets.size} detail pages audited`).toEqual([]);
});

for (const path of PUBLIC_ROUTES) {
  test.describe(`document structure ${path}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript(installAudit);
      const response = await page.goto(path, { waitUntil: "domcontentloaded" });
      expect(response?.status(), `${path} did not render successfully`).toBeLessThan(400);
      await page.locator("#main").waitFor({ state: "visible" });
    });

    test(`${path} has one non-empty h1`, async ({ page }) => {
      const { h1 } = await auditStructure(page);
      expect(h1, `${path} must render exactly one visible <h1>`).toHaveLength(1);
      expect(h1[0].length, `${path} <h1> is empty`).toBeGreaterThan(0);
    });

    test(`${path} heading levels never skip`, async ({ page }) => {
      const { headingJumps } = await auditStructure(page);
      expect(headingJumps, `${path} skips heading levels`).toEqual([]);
    });

    test(`${path} has no duplicate ids`, async ({ page }) => {
      const { duplicateIds } = await auditStructure(page);
      expect(duplicateIds, `${path} renders duplicate element ids`).toEqual([]);
    });

    test(`${path} names every interactive control`, async ({ page }) => {
      const { unnamedControls } = await auditStructure(page);
      expect(unnamedControls, `${path} has controls without an accessible name`).toEqual([]);
    });

    test(`${path} gives every image an alt attribute`, async ({ page }) => {
      const { imagesMissingAlt } = await auditStructure(page);
      expect(imagesMissingAlt, `${path} has images without an alt attribute`).toEqual([]);
    });

    test(`${path} keeps body text at or above 11px`, async ({ page }) => {
      const { tinyText } = await auditStructure(page);
      expect(tinyText, `${path} renders text below 11px`).toEqual([]);
    });
  });
}
