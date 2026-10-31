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
