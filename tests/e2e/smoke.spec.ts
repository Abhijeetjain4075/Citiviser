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

test("the configured PWA manifest is served as JSON and unknown manifest aliases are not city pages", async ({ request }) => {
  const manifestResponse = await request.get("/manifest.json");
  expect(manifestResponse.status()).toBe(200);
  expect(manifestResponse.headers()["content-type"]).toContain("application/json");

  const manifest = await manifestResponse.json();
  expect(manifest.name).toMatch(/Citiviser/i);
  expect(manifest.start_url).toBe("/");
  expect(manifest.scope).toBe("/");

  // The application links to /manifest.json; the unconfigured .webmanifest
  // alias must not fall through to the top-level dynamic city route.
  const unconfiguredAlias = await request.get("/manifest.webmanifest");
  expect(unconfiguredAlias.status()).toBe(404);
});

test("known city pages remain available through the root-segment guard", async ({ request }) => {
  const response = await request.get("/delhi");
  expect(response.status()).toBe(200);
});

test("known cities without inventory remain noindex coming-soon pages", async ({ page }) => {
  const response = await page.goto("/mumbai");
  expect(response?.status()).toBe(200);

  await expect(page.getByRole("heading", { name: /Venues Coming Soon.*Mumbai/i })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});

test("unknown root-level paths return a real HTTP 404", async ({ request }) => {
  const response = await request.get("/nonexistent-audit-path");
  expect(response.status()).toBe(404);
});

test("protected routes retain authentication redirects for anonymous requests", async ({ request }) => {
  const protectedPaths = [
    "/admin",
    "/host/listings",
    "/guest",
    "/booking",
    "/notification",
  ];

  for (const path of protectedPaths) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect([302, 307, 308]).toContain(response.status());

    const location = response.headers()["location"];
    expect(location).toBeTruthy();
    const redirect = new URL(location!);
    expect(redirect.searchParams.get("auth")).toBe("required");
    expect(redirect.searchParams.get("next")).toBe(path);
  }
});

test("support and policy routes publish page-specific social metadata", async ({ page }) => {
  const routes = ["/contact", "/privacy", "/terms", "/host"];

  for (const path of routes) {
    await page.goto(path);
    const title = await page.title();

    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", title);
    await expect(page.locator('meta[name="twitter:title"]')).toHaveAttribute("content", title);

    const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
    const openGraphUrl = await page.locator('meta[property="og:url"]').getAttribute("content");
    expect(canonical).not.toBeNull();
    expect(openGraphUrl).not.toBeNull();
    expect(new URL(canonical!).pathname).toBe(path);
    expect(new URL(openGraphUrl!).pathname).toBe(path);
  }
});

test("database-backed detail failures do not become streamed HTTP 200 soft 404s", async ({ request }) => {
  const paths = [
    "/blog/no-such-article-citiviser-audit-2026",
    "/venues/no-such-venue-citiviser-audit-2026",
    "/track/no-such-request-citiviser-audit-2026",
  ];

  for (const path of paths) {
    const response = await request.get(path);
    // A connected database with no matching row returns 404. An unavailable
    // database returns 500/503. Neither condition may be disguised as HTTP 200.
    expect([404, 500, 503]).toContain(response.status());
  }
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
