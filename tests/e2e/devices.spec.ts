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
    expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(24);
  }
  await ctx.close();
});


test("PWA install banner flows below the navigation on phone-390", async ({ browser }) => {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    try { localStorage.removeItem("cv_pwa_banner_dismissed_at"); } catch { /* private mode */ }
  });
  await page.goto("/", { waitUntil: "domcontentloaded", timeout: 30000 });
  await expect(page.getByTestId("pwa-install-listener-ready")).toBeAttached();
  const header = page.getByRole("banner").first();
  await expect(header).toBeVisible();

  // beforeinstallprompt is browser-controlled; dispatch a synthetic event to
  // exercise the UI without invoking a native install prompt in CI.
  await page.evaluate(() => {
    window.dispatchEvent(new Event("beforeinstallprompt", { cancelable: true }));
  });

  const banner = page.getByTestId("pwa-install-banner");
  await expect(banner).toBeVisible();
  const headerBox = await header.boundingBox();
  const bannerBox = await banner.boundingBox();
  expect(headerBox).not.toBeNull();
  expect(bannerBox).not.toBeNull();
  expect(bannerBox!.y).toBeGreaterThanOrEqual(headerBox!.y + headerBox!.height - 1);
  await ctx.close();
});

test("AI assistant is hidden while the mobile filter dialog is open", async ({ browser }) => {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await ctx.newPage();
  await page.goto("/venues?city=Delhi%20NCR", { waitUntil: "domcontentloaded", timeout: 30000 });

  const assistant = page.locator(".civi-ai-assistant");
  await expect(assistant.first()).toBeVisible();
  await page.getByRole("button", { name: "Filters" }).click();
  await expect(page.getByRole("dialog", { name: "Filter options" })).toBeVisible();
  await expect(assistant.first()).toBeHidden();
  await expect(assistant.last()).toBeHidden();
  await ctx.close();
});

test("empty catalogue explains the host-owned publication requirement", async ({ page }) => {
  await page.goto("/venues?city=Delhi%20NCR", { waitUntil: "domcontentloaded", timeout: 30000 });
  await expect(page.getByRole("heading", { name: "No published listings in this area yet" })).toBeVisible();
  await expect(page.getByRole("link", { name: "List your venue or stay" })).toHaveAttribute("href", "/host");
});
