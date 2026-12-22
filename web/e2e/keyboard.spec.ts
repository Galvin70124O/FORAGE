// BUILD_PLAN 5.3: the whole app with the keyboard only. Every control is reachable by Tab, shows a focus ring and has a
// name; the skip link works; the More sheet keeps focus inside and gives it back.
import { expect, test, type Page } from "@playwright/test";
import { ANA, fakeApi, jsonReply } from "./api";
import { ACCOUNT, DATA_SCREENS } from "./states";
import { HOME } from "./fixtures";

const MAX_TABS = 150;

async function open(page: Page, url: string, ok: Record<string, unknown>) {
  await fakeApi(page, { "GET /api/me": jsonReply(ANA), ...Object.fromEntries(Object.entries(ok).map(([key, body]) => [key, jsonReply(body)])) });
  await page.goto(url);
  await page.getByRole("heading", { level: 1 }).waitFor();
  await page.waitForTimeout(500); // the settle time some cards ignore taps for, and the entrance
}

/** Tab through the page once; what each stop looked like to a keyboard user. */
async function tabThrough(page: Page) {
  const stops: { key: string; name: string; ring: boolean }[] = [];
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (let i = 0; i < MAX_TABS; i++) {
    await page.keyboard.press("Tab");
    const stop = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      if (!el || el === document.body) return null;
      const style = getComputedStyle(el);
      const ring = style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 2;
      const name = (el.getAttribute("aria-label") || (el as HTMLInputElement).labels?.[0]?.textContent || el.textContent || el.getAttribute("title") || "").trim();
      const key = `${el.tagName}|${name}|${Math.round(el.getBoundingClientRect().top + window.scrollY)}|${Math.round(el.getBoundingClientRect().left)}`;
      return { key, name, ring };
    });
    if (!stop) break; // focus left the page
    if (stops.some((seen) => seen.key === stop.key)) break; // came round again
    stops.push(stop);
  }
  return stops;
}

const interactiveCount = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea, summary")]
  .filter((el) => el.checkVisibility() && !(el as HTMLButtonElement).disabled && el.tabIndex >= 0 && getComputedStyle(el).visibility !== "hidden").length);

for (const screen of [...DATA_SCREENS, ACCOUNT]) {
  test(`keyboard: ${screen.name} is fully reachable, ringed and named`, async ({ page }) => {
    await open(page, screen.url, screen.ok);
    const stops = await tabThrough(page);
    expect(stops.filter((stop) => !stop.ring).map((stop) => stop.name)).toEqual([]);
    expect(stops.filter((stop) => stop.name === "").map((stop) => stop.key)).toEqual([]);
    expect(stops.length).toBeGreaterThanOrEqual(await interactiveCount(page)); // none skipped (radio-style groups may add)
  });
}

test("keyboard: the skip link is first and moves focus into the page", async ({ page }) => {
  await open(page, "/", { "GET /api/home": HOME });
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  expect(await page.evaluate(() => document.activeElement?.closest("main") !== null || document.activeElement?.tagName === "MAIN")).toBe(true);
});

test("keyboard: the More sheet traps focus, closes with Escape and returns focus", async ({ page }) => {
  await open(page, "/", { "GET /api/home": HOME });
  const more = page.getByRole("button", { name: "More" });
  await more.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press("Tab");
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  }
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press("Shift+Tab");
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(more).toBeFocused();
});

test("keyboard: tabs in My data move with the arrow keys", async ({ page }) => {
  const screen = DATA_SCREENS.find((s) => s.name === "data")!;
  await open(page, screen.url, screen.ok);
  const tabs = page.getByRole("tab");
  await tabs.first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(tabs.nth(1)).toBeFocused();
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("End");
  await expect(tabs.last()).toBeFocused();
  await page.keyboard.press("Home");
  await expect(tabs.first()).toBeFocused();
});
