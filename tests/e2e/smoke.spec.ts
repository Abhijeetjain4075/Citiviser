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

  await expect(assistantRoot).toBeHidden();
  await expect(assistantRoot).toHaveAttribute("aria-hidden", "true");
  await expect(assistantRoot).toHaveAttribute("inert", "");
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
  const modalIsolationDiagnostic = await page.evaluate(() => {
    const root = document.querySelector<HTMLElement>("#citiviser-ai-assistant");
    const activeModals = Array.from(document.querySelectorAll<HTMLElement>('[aria-modal="true"]'))
      .map((modal) => ({
        label: modal.getAttribute("aria-label"),
        hidden: modal.hidden,
        hasLayoutBox: modal.getClientRects().length > 0,
        visibility: getComputedStyle(modal).visibility,
      }));
    const ancestors: Array<Record<string, unknown>> = [];
    let node: HTMLElement | null = root;
    while (node) {
      const style = getComputedStyle(node);
      const rect = node.getBoundingClientRect();
      ancestors.push({
        tag: node.tagName,
        id: node.id || null,
        className: typeof node.className === "string" ? node.className : null,
        hidden: node.hidden,
        display: style.display,
        visibility: style.visibility,
        opacity: style.opacity,
        contentVisibility: style.contentVisibility,
        rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      });
      node = node.parentElement;
    }
    return {
      rootHidden: root?.hidden,
      rootAriaHidden: root?.getAttribute("aria-hidden"),
      rootInert: root?.hasAttribute("inert"),
      rootConnected: root?.isConnected,
      rootRectCount: root?.getClientRects().length,
      duplicateIds: document.querySelectorAll("#citiviser-ai-assistant").length,
      isolationState: root?.dataset.modalIsolationActive,
      ancestors,
      activeModals,
    };
  });
  console.log("[modal-isolation-diagnostic]", JSON.stringify(modalIsolationDiagnostic));
  await expect.poll(() => page.locator('[aria-modal="true"]').evaluateAll(
    (elements) => elements.filter((element) => {
      const modal = element as HTMLElement;
      return !modal.hidden && modal.getClientRects().length > 0 && getComputedStyle(modal).visibility !== "hidden";
    }).length,
  )).toBe(0);
  await expect(assistantRoot).toBeVisible();
  await expect(assistantRoot).not.toHaveAttribute("aria-hidden", "true");
  await expect(assistantRoot).not.toHaveAttribute("inert");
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
