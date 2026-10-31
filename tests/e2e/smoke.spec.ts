import { test, expect } from "@playwright/test";

// Read-only smoke suite: no logins, no writes, no UTR submissions.
// Run locally:  npm run dev  (then)  npm run test:e2e
// Prod smoke:   PLAYWRIGHT_BASE_URL=https://citiviser.vercel.app npm run test:e2e

test("homepage renders marketplace hero", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/Citiviser/i);
  await expect(page.getByRole("main")).toBeVisible();
  await expect(page.getByRole("link", { name: /browse venues/i })).toBeVisible();
});

test("venues directory exposes a visible page heading", async ({ page }) => {
  await page.goto("/venues");
  await expect(page.getByRole("main")).toBeVisible();
  await expect(page.getByRole("heading", {
    level: 1,
    name: /event venues and stays in/i,
  })).toBeVisible();
});

test("public routes expose exactly one main landmark", async ({ page }) => {
  for (const path of ["/", "/venues", "/host", "/contact", "/privacy", "/terms"]) {
    await page.goto(path, { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("main"), path).toHaveCount(1);
  }
});

test("host portal entry control is an explicit non-submit button", async ({ page }) => {
  await page.goto("/host");
  const portal = page.getByRole("button", { name: /access host portal/i });
  await expect(portal).toBeVisible();
  await expect(portal).toHaveAttribute("type", "button");
});

test("mobile contact and host assistant controls do not overlay page content", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();

  for (const path of ["/contact", "/host"]) {
    await page.goto(path, { waitUntil: "domcontentloaded" });
    const content = page.locator("#main");
    const assistant = page.getByRole("button", {
      name: /open ai assistant/i,
    });
    await expect(content).toBeVisible();
    await expect(assistant).toBeVisible();

    const contentBox = await content.boundingBox();
    const assistantBox = await assistant.boundingBox();
    expect(contentBox, path).not.toBeNull();
    expect(assistantBox, path).not.toBeNull();
    // The collapsed mobile assistant is placed after the page content in
    // normal document flow, rather than overlaying forms or feature cards.
    expect(assistantBox!.y).toBeGreaterThanOrEqual(
      contentBox!.y + contentBox!.height - 1,
    );
  }

  await context.close();
});

test("health endpoint follows the database readiness contract", async ({ request }) => {
  const res = await request.get("/api/health");
  expect([200, 503]).toContain(res.status());
  expect(res.headers()["cache-control"]).toContain("no-store");

  const body = await res.json();
  expect(body).toMatchObject({ ok: expect.any(Boolean) });

  if (res.status() === 200) {
    expect(body.ok).toBe(true);
    expect(body.checks?.postgres?.ok).toBe(true);
  } else {
    expect(body.ok).toBe(false);
    expect(body.checks?.postgres?.error).toBe("Database connection unavailable");
    expect(JSON.stringify(body)).not.toMatch(/postgresql:\/\/|password|hostaddr|pooler/i);
  }
});

test("robots, sitemap and RSS feed resolve", async ({ request }) => {
  for (const path of ["/robots.txt", "/sitemap.xml", "/feed.xml"]) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(200);
  }
});
