// BUILD_PLAN 5.2: phone feel on an iPhone and a Pixel profile, and no sideways scroll at 320 px.
// The touch rules come from the mobile-native skill: 44 px targets, 16 px fields (no iOS zoom), zoom never disabled.
import { devices, expect, test, type Page } from "@playwright/test";
import { ANA, fakeApi, jsonReply } from "./api";
import { ACCOUNT, DATA_SCREENS } from "./states";

const PROFILES = { iphone: devices["iPhone 13"], pixel: devices["Pixel 7"] } as const;
const MIN_TARGET = 44;

async function open(page: Page, screen: (typeof DATA_SCREENS)[number]) {
  const ok = Object.fromEntries(Object.entries(screen.ok).map(([key, body]) => [key, jsonReply(body)]));
  await fakeApi(page, { "GET /api/me": jsonReply(ANA), ...ok });
  await page.goto(screen.url);
  await expect(page.getByRole("heading", { level: 1, name: screen.heading })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

/** Every control a thumb has to hit, measured as the person sees it (a checkbox counts with its label row). */
const smallTargets = (page: Page) => page.evaluate((min) => {
  const small: string[] = [];
  for (const el of document.querySelectorAll<HTMLElement>("button, a[href], input, select, summary, [role='button']")) {
    const box = (el.closest("label, .shop__row") ?? el).getBoundingClientRect();
    if (box.width === 0 || box.height === 0) continue; // hidden
    const inline = el.tagName === "A" && el.closest("p, li") && !el.classList.contains("button");
    if (inline) continue; // a link inside a sentence is as big as its words
    if (box.height < min || (box.width < min && el.tagName !== "A")) small.push(`${el.tagName.toLowerCase()} "${(el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 30)}" ${Math.round(box.width)}x${Math.round(box.height)}`);
  }
  return small;
}, MIN_TARGET);

for (const [profile, device] of Object.entries(PROFILES)) {
  const { defaultBrowserType: _unused, ...emulation } = device; // run in the installed Chrome, with the phone's size, touch and agent
  test.describe(profile, () => {
    test.use(emulation);

    for (const screen of [...DATA_SCREENS, ACCOUNT]) {
      test(`${screen.name}: targets, field size and no sideways scroll`, async ({ page }) => {
        await open(page, screen);
        expect(await smallTargets(page)).toEqual([]);
        const fieldSizes = await page.evaluate(() => [...document.querySelectorAll("input:not([type=checkbox]):not([type=radio]), select, textarea")].map((el) => parseFloat(getComputedStyle(el).fontSize)));
        expect(fieldSizes.every((size) => size >= 16)).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      });
    }
  });
}

test.describe("320 px", () => {
  test.use({ viewport: { width: 320, height: 640 } });
  for (const screen of [...DATA_SCREENS, ACCOUNT]) {
    test(`${screen.name} does not scroll sideways`, async ({ page }) => {
      await open(page, screen);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    });
  }
});

test("the page keeps pinch zoom and paints under the notch", async ({ page }) => {
  await page.goto("/check.html");
  await page.goto("/");
  const viewport = await page.locator('meta[name="viewport"]').getAttribute("content");
  expect(viewport).toContain("viewport-fit=cover");
  expect(viewport).not.toMatch(/user-scalable|maximum-scale/);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("-webkit-tap-highlight-color"))).toMatch(/0\)|transparent/);
});
