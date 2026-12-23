// Every screen on a wide laptop: one frame under the top bar, words large enough to read, nothing far from its name.
import { expect, test, type Page } from "@playwright/test";
import { ANA, fakeApi, jsonReply, replies } from "./api";
import { ACCOUNT, DATA_SCREENS } from "./states";

const SMALLEST_PX = 15;
const smallWords = (page: Page) => page.locator("body *").evaluateAll((els, smallest) => els.filter((el) =>
  [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent!.trim()) && parseFloat(getComputedStyle(el).fontSize) < smallest).map((el) => `${el.className}: ${el.textContent}`), SMALLEST_PX);

for (const { name, url, heading, ok } of [...DATA_SCREENS, ACCOUNT]) {
  test(`${name} at 1920 px starts under FORAGE, ends under the email, and has no small words`, async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await fakeApi(page, { "GET /api/me": jsonReply(ANA), ...replies(ok) });
    await page.goto(url);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeAttached();
    await expect(page.locator(".skeleton, .shelf--loading")).toHaveCount(0);
    const left = await page.locator(".brand").evaluate((el) => el.getBoundingClientRect().left);
    const right = await page.locator(".nav__person").evaluate((el) => el.getBoundingClientRect().right);
    // what stands furthest left and right among the words (a shelf's thin line may run on)
    const words = await page.locator("main :is(h1, h2, p, button, a, label, .item__name)").evaluateAll((els) => {
      const boxes = els.map((el) => el.getBoundingClientRect()).filter((box) => box.width > 1);
      return { left: Math.min(...boxes.map((box) => box.left)), right: Math.max(...boxes.map((box) => box.right)) };
    });
    expect(Math.abs(words.left - left)).toBeLessThanOrEqual(1);
    expect(words.right).toBeLessThanOrEqual(right + 1);
    expect(await smallWords(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test("I bought keeps a price near its food, and shows the whole drawing of a bill", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const bought = DATA_SCREENS.find((screen) => screen.name === "bought")!;
  await fakeApi(page, { "GET /api/me": jsonReply(ANA), ...replies(bought.ok) });
  await page.goto(bought.url);
  const row = page.getByRole("list", { name: "Recently bought" }).getByRole("listitem").first();
  expect((await row.boundingBox())!.width).toBeLessThan(500);
  const scan = (await page.locator(".scan").boundingBox())!, bill = (await page.locator(".scan .pic").boundingBox())!;
  expect(Math.abs(bill.y + bill.height / 2 - (scan.y + scan.height / 2))).toBeLessThanOrEqual(3);
});

test("the sample shelf on sign-in is the list a laptop shows inside", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await fakeApi(page, { "GET /api/me": jsonReply({ detail: "not_signed_in" }, 401) });
  await page.goto("/");
  await expect(page.getByText("A sample shelf, not real data")).toBeVisible();
  for (const row of await page.locator(".welcome .item").all()) { // one line: the drawing's row is no taller, and the amount stands beside the name
    const name = (await row.locator(".item__name").boundingBox())!, amount = (await row.locator(".item__amount").boundingBox())!;
    expect(amount.x).toBeGreaterThanOrEqual(name.x + name.width);
    expect(Math.abs(amount.y + amount.height / 2 - (name.y + name.height / 2))).toBeLessThanOrEqual(2);
  }
  expect(await smallWords(page)).toEqual([]);
});
