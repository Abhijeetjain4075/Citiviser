import { test, expect } from "@playwright/test";

// Read-only smoke suite: no logins, no writes, no UTR submissions.
// Run locally:  npm run dev  (then)  npm run test:e2e
// Prod smoke:   PLAYWRIGHT_BASE_URL=https://citiviser.vercel.app npm run test:e2e

test("homepage renders marketplace hero", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/Citiviser/i);
  await expect(page.locator("#main-content")).toBeVisible();
});

test("venues directory loads", async ({ page }) => {
  await page.goto("/venues");
  await expect(page.locator("#main")).toBeVisible();
});

test("health endpoint reports status", async ({ request }) => {
  const res = await request.get("/api/health");
  expect([200, 429, 503]).toContain(res.status());
});

test("robots + sitemap resolve", async ({ request }) => {
  for (const path of ["/robots.txt", "/sitemap.xml", "/feed.xml"]) {
    const res = await request.get(path);
    expect([200, 429]).toContain(res.status());
  }
});

test("PWA manifest is discoverable and served as a web manifest", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");

  const response = await request.get("/manifest.webmanifest");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toMatch(/application\/(manifest\+json|json)/i);

  const payload = await response.json();
  expect(payload.name).toContain("Citiviser");
  expect(payload.start_url).toBe("/");
  expect(payload.scope).toBe("/");
  expect(Array.isArray(payload.icons)).toBe(true);
  expect(payload.icons.some((icon: { src?: string }) => icon.src === "/android-chrome-192x192.png")).toBe(true);
});

test("mobile install prompt stays below the site header", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // Observe the actual client-side event subscription so the synthetic
  // install event is dispatched only after PWAInstallBanner has hydrated.
  await page.addInitScript(() => {
    const original = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (type, listener, options) {
      if (this === window && type === "beforeinstallprompt") {
        document.documentElement.dataset.pwaInstallListener = "ready";
      }
      return original.call(this, type, listener, options);
    };
  });
  await page.goto("/");
  await expect(page.getByRole("banner")).toBeVisible();
  await page.waitForFunction(() => document.documentElement.dataset.pwaInstallListener === "ready");

  await page.evaluate(() => {
    window.dispatchEvent(new Event("beforeinstallprompt", { cancelable: true }));
  });

  const banner = page.getByTestId("pwa-install-banner");
  await expect(banner).toBeVisible();
  const headerBox = await page.getByRole("banner").boundingBox();
  const bannerBox = await banner.boundingBox();

  expect(headerBox).not.toBeNull();
  expect(bannerBox).not.toBeNull();
  expect(bannerBox!.y).toBeGreaterThanOrEqual(headerBox!.y + headerBox!.height - 1);
});

test("mobile filters layer above the floating AI assistant", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/venues");
  await page.getByRole("button", { name: /filters/i }).click();

  const dialog = page.getByRole("dialog", { name: "Filter options" });
  await expect(dialog).toBeVisible();

  const stacking = await page.evaluate(() => {
    const dialogElement = document.querySelector<HTMLElement>('[role="dialog"][aria-label="Filter options"]');
    const assistantButton = document.querySelector<HTMLElement>('button[aria-label^="Open AI assistant"]');
    if (!dialogElement || !assistantButton?.parentElement) return null;
    return {
      dialog: Number.parseInt(getComputedStyle(dialogElement).zIndex, 10),
      assistant: Number.parseInt(getComputedStyle(assistantButton.parentElement).zIndex, 10),
    };
  });

  expect(stacking).not.toBeNull();
  expect(stacking!.dialog).toBeGreaterThan(stacking!.assistant);
});

test("empty public inventory is not confused with a database outage", async ({ page }) => {
  await page.goto("/venues");
  await expect(page.locator("#main")).toBeVisible();
  const empty = page.getByRole("heading", { name: /no host-claimed listings are currently published/i });
  const unavailable = page.getByRole("heading", { name: /venue listings are temporarily unavailable/i });
  const filtered = page.getByRole("heading", { name: /no matching venues/i });
  await expect(empty.or(unavailable).or(filtered)).toBeVisible();
});

test("homepage distinguishes empty supply from a catalogue service failure", async ({ page }) => {
  await page.goto("/");
  const unavailable = page.getByRole("heading", { name: /listings are temporarily unavailable/i });
  const empty = page.getByRole("heading", { name: /no host-claimed listings are currently published/i });
  await expect(unavailable.or(empty)).toBeVisible();
});
