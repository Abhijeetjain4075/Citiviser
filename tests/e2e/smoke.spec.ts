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

test("existing JSON manifest remains discoverable through the root city guard", async ({ request }) => {
  const manifestResponse = await request.get("/manifest.json");
  expect(manifestResponse.status()).toBe(200);
  expect(manifestResponse.headers()["content-type"]).toContain("application/json");

  const manifest = await manifestResponse.json();
  expect(manifest.name).toMatch(/Citiviser/i);
  expect(manifest.start_url).toBe("/");
  expect(manifest.scope).toBe("/");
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

test("known city pages remain available through the root-segment guard", async ({ request }) => {
  const response = await request.get("/delhi");
  expect(response.status()).toBe(200);
});

// State-aware by design: this suite runs both against an empty catalogue (CI,
// no DATABASE_URL) and against a seeded database. The invariant is the pairing
// of state and indexability, not one hardcoded data state.
test("a known city page is either noindex-coming-soon or lists real inventory", async ({ page }) => {
  const response = await page.goto("/mumbai");
  expect(response?.status()).toBe(200);

  const comingSoon = page.getByRole("heading", { name: /Venues Coming Soon.*Mumbai/i });
  const robots = (await page.locator('meta[name="robots"]').getAttribute("content")) ?? "";

  if (await comingSoon.isVisible()) {
    // No inventory for this city: the page must stay out of the index.
    expect(robots).toMatch(/noindex/);
  } else {
    // Inventory exists: the page must list it and remain indexable.
    await expect(page.locator('a[href^="/venues/"]').first()).toBeVisible();
    expect(robots).not.toMatch(/noindex/);
  }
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

test("database-backed detail misses never become streamed HTTP 200 soft 404s", async ({ request }) => {
  const paths = [
    "/blog/no-such-article-citiviser-audit-2026",
    "/venues/no-such-venue-citiviser-audit-2026",
    "/track/no-such-request-citiviser-audit-2026",
  ];

  for (const path of paths) {
    const response = await request.get(path);
    // A connected database with no matching row returns 404. A database
    // outage is a 500/503. Neither is allowed to masquerade as HTTP 200.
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

test("mobile filter modal isolates the floating AI assistant from keyboard focus", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/venues");

  const assistantRoot = page.locator("#citiviser-ai-assistant");
  const assistantButton = page.locator('button[aria-label^="Open AI assistant"]');
  await expect(assistantButton).toBeVisible();

  await page.getByRole("button", { name: /filters/i }).click();
  const dialog = page.getByRole("dialog", { name: "Filter options" });
  await expect(dialog).toBeVisible();

  // The wrapper has no layout box because its only child is position:fixed.
  // Assert its semantic isolation state, and visibility of the real control.
  await expect(assistantRoot).toHaveAttribute("hidden", "");
  await expect(assistantRoot).toHaveAttribute("aria-hidden", "true");
  await expect(assistantRoot).toHaveAttribute("inert", "");
  await expect(assistantButton).toBeHidden();
  const assistantOwnsFocus = await assistantRoot.evaluate(
    (element) => element.contains(document.activeElement),
  );
  expect(assistantOwnsFocus).toBe(false);

  const programmaticFocusEnteredAssistant = await assistantButton.evaluate((button: HTMLButtonElement) => {
    button.focus();
    return document.activeElement === button;
  });
  expect(programmaticFocusEnteredAssistant).toBe(false);

  await page.getByRole("button", { name: "Close filters" }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => page.locator('[aria-modal="true"]').evaluateAll(
    (elements) => elements.filter((element) => {
      const modal = element as HTMLElement;
      return !modal.hidden && modal.getClientRects().length > 0 && getComputedStyle(modal).visibility !== "hidden";
    }).length,
  )).toBe(0);
  await expect(assistantRoot).not.toHaveAttribute("hidden");
  await expect(assistantRoot).not.toHaveAttribute("aria-hidden", "true");
  await expect(assistantRoot).not.toHaveAttribute("inert");
  await expect(assistantButton).toBeVisible();
});

test("empty public inventory is not confused with a database outage", async ({ page }) => {
  await page.goto("/venues");
  await expect(page.locator("#main")).toBeVisible();
  const empty = page.getByRole("heading", { name: /no host-claimed listings are currently published/i });
  const unavailable = page.getByRole("heading", { name: /venue listings are temporarily unavailable/i });
  const filtered = page.getByRole("heading", { name: /no matching venues/i });

  // With inventory the grid must win and no diagnostic may appear; without
  // inventory exactly one of the three distinct states must be rendered.
  if ((await page.locator('a[href^="/venues/"]').count()) > 0) {
    await expect(empty).toHaveCount(0);
    await expect(unavailable).toHaveCount(0);
    await expect(filtered).toHaveCount(0);
  } else {
    await expect(empty.or(unavailable).or(filtered)).toBeVisible();
  }
});

test("homepage distinguishes empty supply from a catalogue service failure", async ({ page }) => {
  await page.goto("/");
  const unavailable = page.getByRole("heading", { name: /listings are temporarily unavailable/i });
  const empty = page.getByRole("heading", { name: /no host-claimed listings are currently published/i });

  // With inventory the page must show listings and neither diagnostic; without
  // inventory it must never render a blank grid, only one of the two states.
  if ((await page.locator('a[href^="/venues/"]').count()) > 0) {
    await expect(unavailable).toHaveCount(0);
    await expect(empty).toHaveCount(0);
  } else {
    await expect(unavailable.or(empty)).toBeVisible();
  }
});
