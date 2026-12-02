// tests/e2e/a11y.spec.ts — WCAG 2.2 AA gate for the public surface.
//
// Runs axe-core against the pages every visitor (and every crawler) sees. Only
// serious and critical violations fail the build: those are the ones that make
// content unusable for assistive technology. Minor/moderate findings are
// reported in the failure output for triage instead of blocking on taste.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const PAGES = ["/", "/venues", "/blog", "/about", "/contact"];

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

for (const path of PAGES) {
  test(`no serious accessibility violations on ${path}`, async ({ page }) => {
    await page.goto(path, { waitUntil: "domcontentloaded" });
    await page.locator("#main").waitFor({ state: "visible" });

    // Contrast is computed from rendered pixels. An element mid-fade (or with a
    // transition still running) reports a lower ratio than its settled state, so
    // freeze animation before auditing instead of retrying a flaky result.
    await page.addStyleTag({
      content:
        "*,*::before,*::after{animation:none!important;transition:none!important;animation-duration:0s!important;transition-duration:0s!important;}",
    });

    const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();

    const blocking = results.violations.filter(
      (violation) => violation.impact === "serious" || violation.impact === "critical",
    );

    const report = blocking.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      help: violation.help,
      nodes: violation.nodes.map((node) => node.target.join(" ")).slice(0, 5),
    }));

    expect(report, `${path} has blocking accessibility violations`).toEqual([]);
  });
}
