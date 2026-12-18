import { test, expect } from "@playwright/test";

// Layout regressions that no assertion covered: the navbar and the category
// bar are `position: sticky`, but an `overflow-x: hidden` on html/body turns the
// document into a scroll container and stops both from sticking — while every
// element still reports `position: sticky` in computed style. Only scrolling
// and measuring the rect proves it.

const SCROLL_BY = 900;

async function headerTop(page: import("@playwright/test").Page) {
  return page.evaluate(() => {
    const header = document.querySelector('header[role="banner"]');
    return header ? Math.round(header.getBoundingClientRect().top) : null;
  });
}

for (const path of ["/", "/venues"]) {
  test(`the navbar stays pinned to the viewport on ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(path, { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("banner")).toBeVisible();

    // `scroll-behavior: smooth` is on <html>, so this must be instant or the
    // measurement races the animation.
    await page.evaluate((offset) => window.scrollTo({ top: offset, behavior: "instant" }), SCROLL_BY);
    // Short pages cannot scroll the full distance; any real scroll proves the
    // header has content passing underneath it.
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(50);

    const top = await headerTop(page);
    expect(top).not.toBeNull();
    // Pinned: the header's top edge is the viewport top, not -900.
    expect(Math.abs(top!)).toBeLessThanOrEqual(1);

    // And it has an opaque-ish background, so content scrolling underneath is
    // not read through it (the `bg-white/97` dead-class bug).
    const background = await page.evaluate(() => {
      const header = document.querySelector('header[role="banner"]');
      return header ? getComputedStyle(header).backgroundColor : "";
    });
    expect(background).not.toBe("rgba(0, 0, 0, 0)");
  });
}

test("the category bar sticks directly under the navbar", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const bar = page.locator('[aria-label="Venue category filter"]');
  await expect(bar).toBeVisible();

  // The seeded fixture is too short to scroll the bar up to its offset, so a
  // spacer is appended: this asserts the sticky mechanics, not the fixture size.
  const pinned = await page.evaluate(async () => {
    const header = document.querySelector('header[role="banner"]');
    const category = document.querySelector('[aria-label="Venue category filter"]');
    if (!header || !category) return null;
    const spacer = document.createElement("div");
    spacer.style.height = "2000px";
    document.body.appendChild(spacer);

    const naturalTop = category.getBoundingClientRect().top + window.scrollY;
    // `scroll-behavior: smooth` is on <html>, so this must be instant or the
    // measurement races the animation.
    window.scrollTo({ top: naturalTop + 200, behavior: "instant" });
    await new Promise((resolve) => setTimeout(resolve, 50));
    const measured = {
      gap: category.getBoundingClientRect().top - header.getBoundingClientRect().bottom,
      barTop: Math.round(category.getBoundingClientRect().top),
      scrollY: Math.round(window.scrollY),
      spacerHeight: spacer.offsetHeight,
    };
    spacer.remove();
    return measured;
  });

  expect(pinned).not.toBeNull();
  expect(pinned!.scrollY).toBeGreaterThan(200);
  // Still on screen (pinned) and flush under the header: no sliver of scrolling
  // content between them (the 65px header and 64px offset is the allowance).
  expect(pinned!.barTop).toBeGreaterThan(0);
  expect(Math.abs(pinned!.gap)).toBeLessThanOrEqual(2);
});

test("the modal layer sits above the floating assistant and the header", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  // The navbar streams in behind a Suspense boundary; measure the real header,
  // not the placeholder that precedes it.
  await page.getByRole("banner").waitFor({ state: "attached" });
  const layers = await page.evaluate(() => {
    const z = (selector: string) => {
      const element = document.querySelector(selector);
      return element ? Number(getComputedStyle(element).zIndex) : null;
    };
    return {
      nav: z("header"),
      assistant: z("#citiviser-ai-assistant > div"),
    };
  });
  expect(layers.nav).not.toBeNull();
  expect(layers.assistant).not.toBeNull();
  // The assistant floats above the header, but the modal scale must be above
  // the assistant (that inversion is what put the sign-in dialog underneath it).
  const modalZ = await page.evaluate(() => {
    // Read the token contract from the computed stylesheet instead of opening
    // the dialog (which needs a signed-out click and a live auth client).
    const probe = document.createElement("div");
    probe.className = "z-modal";
    document.body.appendChild(probe);
    const value = Number(getComputedStyle(probe).zIndex);
    probe.remove();
    return value;
  });
  expect(modalZ).toBeGreaterThan(layers.assistant!);
});
