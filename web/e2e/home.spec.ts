// BUILD_PLAN 2.5: an empty account shows the first-run state; Home survives the worst realistic data (break-ui) and its
// own request being slow, without moving the page.
import { expect, test } from "@playwright/test";
import { ANA, fakeApi, htmlReply, jsonReply, recordShifts, shifts } from "./api";
import { HOME, HOME_EMPTY, HOME_WORST } from "./fixtures";

const noSideScroll = (page: import("@playwright/test").Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("an empty account shows the first-run state with one way forward", async ({ page }) => {
  await recordShifts(page);
  await fakeApi(page, { "GET /api/me": jsonReply(ANA), "GET /api/home": jsonReply(HOME_EMPTY) });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Start by logging what you buy" })).toBeVisible();
  await page.getByRole("link", { name: "Log a purchase" }).click();
  await expect(page).toHaveURL(/\/bought$/);
  expect(await shifts(page)).toBeLessThan(0.01);
});

test("a kitchen with food in it shows use-first cards and the month's figures", async ({ page }) => {
  await fakeApi(page, { "GET /api/me": jsonReply(ANA), "GET /api/home": jsonReply(HOME) });
  await page.goto("/");
  const list = page.getByRole("list", { name: "Use first" });
  await expect(list.getByRole("listitem")).toHaveCount(5);
  await page.getByRole("button", { name: "Show all (6)" }).click();
  await expect(list.getByRole("listitem")).toHaveCount(6);
  await expect(page.getByText("₹12,480")).toBeVisible();
  await expect(page.getByText(/It has been 9 days/)).toBeVisible();
});

for (const width of [320, 390]) {
  test(`the worst realistic data does not break Home at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await fakeApi(page, { "GET /api/me": jsonReply(ANA), "GET /api/home": jsonReply(HOME_WORST) });
    await page.goto("/");
    await page.getByRole("button", { name: /Show all/ }).click();
    expect(await noSideScroll(page)).toBe(true);
    // no text spills out of its card (a bounding box cannot see that)
    const spills = await page.locator(".food__name, .food__amount, .food__note, .food__category, .stat__value, .stat__label, .pill").evaluateAll(
      (els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent));
    expect(spills).toEqual([]);
    // a figure is never split over two lines (it is smaller, not broken: "₹1,26,76,5 / 00" reads as a different number)
    const split = await page.locator(".stat__value").evaluateAll((els) => els.filter((el) => el.getBoundingClientRect().height > 40).map((el) => el.textContent));
    expect(split).toEqual([]);
    // cards in one row end on the same bottom edge (DESIGN.md §6)
    const rows = await page.locator(".foods > li").evaluateAll((cards) => {
      const byTop = new Map<number, Set<number>>();
      for (const card of cards) {
        const box = card.getBoundingClientRect();
        byTop.set(Math.round(box.top), (byTop.get(Math.round(box.top)) ?? new Set()).add(Math.round(box.bottom)));
      }
      return [...byTop.values()].map((bottoms) => bottoms.size);
    });
    expect(rows.every((distinct) => distinct === 1)).toBe(true);
  });
}

test("Home keeps its title and says it is waking up while its figures load", async ({ page }) => {
  await fakeApi(page, { "GET /api/me": jsonReply(ANA), "GET /api/home": htmlReply(200) });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Home" })).toBeVisible();
  await expect(page.getByText("Waking up the kitchen…")).toBeVisible({ timeout: 6000 });
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
});
