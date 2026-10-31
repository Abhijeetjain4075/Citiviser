import { test, expect } from "@playwright/test";

// Device-compat matrix: the same flows must work from a 360px phone to a
// 1440px desktop with no horizontal overflow and reachable primary CTAs.
// Run: npm run dev (then) npx playwright test devices
const DEVICES = [
  { name: "phone-360", width: 360, height: 740, mobile: true },
  { name: "tablet-768", width: 768, height: 1024, mobile: false },
  { name: "desktop-1440", width: 1440, height: 900, mobile: false },
] as const;

for (const d of DEVICES) {
  test(`no horizontal overflow on ${d.name}`, async ({ browser }) => {
    const ctx = await browser.newContext({
      viewport: { width: d.width, height: d.height },
      isMobile: d.mobile,
      hasTouch: d.mobile,
    });
    const page = await ctx.newPage();
    for (const path of ["/", "/venues", "/about"]) {
      await page.goto(path, { waitUntil: "domcontentloaded", timeout: 30000 });
      const overflow = await page.evaluate(
        () => document.scrollingElement!.scrollWidth - window.innerWidth
      );
      expect(overflow, `${path} @${d.width}px`).toBeLessThanOrEqual(1);
    }
    await ctx.close();
  });
}

test("primary CTAs reachable by touch on phone-360", async ({ browser }) => {
  const ctx = await browser.newContext({
    viewport: { width: 360, height: 740 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await ctx.newPage();
  await page.goto("/", { waitUntil: "domcontentloaded", timeout: 30000 });
  for (const label of [/browse venues/i, /list your venue/i]) {
    const el = page.getByRole("link", { name: label }).first();
    await expect(el).toBeVisible();
    const box = await el.boundingBox();
    expect(box, String(label)).not.toBeNull();
    // WCAG 2.5.8 minimum touch target (accounting for label padding).
    expect(Math.min(box!.width, box!.height), `${String(label)} target dimensions: ${box!.width}×${box!.height}px`).toBeGreaterThanOrEqual(24);
  }
  await ctx.close();
});
