// break-ui on the shell: realistic worst cases for the values it renders (BUILD_PLAN 2.2).
// A long but plausible email, the narrowest phone (320 px), text zoom, and a mouse versus a finger.
import { expect, test } from "@playwright/test";
import { fakeApi, jsonReply } from "./api";

const LONG = { email: "bartholomew.fitzgeraldmontgomery@northwindindustriesholdings.example.com", name: "Aleksandra Wiśniewska-Kowalczyk" };

test.use({ viewport: { width: 320, height: 568 } });

const noSideScroll = (page: import("@playwright/test").Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("a long email and a 320 px screen do not push anything off the page", async ({ page }) => {
  await fakeApi(page, { "GET /api/me": jsonReply(LONG) });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Home" })).toBeVisible();
  expect(await noSideScroll(page)).toBe(true);
  await page.getByRole("button", { name: "More" }).click();
  const signOut = page.getByRole("button", { name: "Sign out" });
  await expect(signOut).toBeInViewport({ ratio: 1 });
  expect(await noSideScroll(page)).toBe(true);
  // the text itself must not spill out of its box (a bounding box cannot see that), nor make the sheet scroll sideways
  const spills = (selector: string) => page.locator(selector).first().evaluate((el) => el.scrollWidth > el.clientWidth);
  expect(await spills(".sheet__foot .hint")).toBe(false);
  expect(await spills(".sheet")).toBe(false);
});

test("the five tab labels stay on one line each at 320 px, every tab at least 44 px wide and tall", async ({ page }) => {
  await fakeApi(page, { "GET /api/me": jsonReply(LONG) });
  await page.goto("/");
  const items = page.getByRole("navigation", { name: "Main" }).locator("a, button");
  await expect(items).toHaveCount(5);
  for (const item of await items.all()) {
    const box = (await item.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(await item.locator("span").last().evaluate((el) => el.getBoundingClientRect().height)).toBeLessThanOrEqual(16);
  }
});

for (const lang of ["en", "hi", "ta"]) {
  test(`no tab label breaks inside a word at 320 px (${lang})`, async ({ page }) => {
    await page.addInitScript((code) => window.localStorage.setItem("forage-lang", code), lang);
    await fakeApi(page, { "GET /api/me": jsonReply(LONG) });
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    await page.evaluate(() => document.fonts.ready);
    const labels = page.getByRole("navigation", { name: /.+/ }).last().locator("a > span:last-child, button > span:last-child");
    await expect(labels).toHaveCount(5);
    const broken = await labels.evaluateAll((spans) => spans.flatMap((span) => {
      const text = span.firstChild as Text;
      return [...text.data.matchAll(/\S+/g)].filter((word) => {
        const range = document.createRange();
        range.setStart(text, word.index);
        range.setEnd(text, word.index + word[0].length);
        return new Set([...range.getClientRects()].map((line) => Math.round(line.top))).size > 1;
      }).map((word) => word[0]);
    }));
    expect(broken).toEqual([]);
    expect(await noSideScroll(page)).toBe(true);
    const tabs = await page.locator(".tabbar .nav__item").evaluateAll((els) => els.map((el) => el.getBoundingClientRect()).map(({ left, right }) => [left, right]));
    tabs.forEach(([left, right], i) => {
      expect(right - left).toBeGreaterThanOrEqual(44);
      if (i > 0) expect(left - tabs[i - 1][1]).toBeGreaterThanOrEqual(4); // two long words never read as one
    });
  });
}

test("the page still fits when the text is zoomed to 200%", async ({ page }) => {
  await fakeApi(page, { "GET /api/me": jsonReply(LONG) });
  await page.goto("/");
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  expect(await noSideScroll(page)).toBe(true);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeInViewport();
});

test("the sign-in screen holds at 320 px", async ({ page }) => {
  await fakeApi(page, { "GET /api/me": jsonReply({ detail: "not_signed_in" }, 401) });
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Sign in with Google" })).toBeInViewport({ ratio: 1 });
  expect(await noSideScroll(page)).toBe(true);
});
