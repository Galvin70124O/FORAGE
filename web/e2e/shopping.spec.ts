// BUILD_PLAN 2.8: ticked items clear, and the WhatsApp link carries exactly the list on screen; worst-case data (break-ui).
import { expect, test, type Page } from "@playwright/test";
import { ANA, fakeApi, jsonReply, replies } from "./api";
import { SHOP, SHOP_EMPTY, SHOP_WORST, shopApi } from "./fixtures";

const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("ticked items clear, and the WhatsApp link carries exactly the list left", async ({ page }) => {
  await fakeApi(page, { "GET /api/me": jsonReply(ANA), ...replies(shopApi(SHOP)) });
  await page.goto("/shopping");
  await expect(page.getByRole("list", { name: "Skip this week" })).toContainText("Atta");
  await page.getByRole("checkbox", { name: /^Milk/ }).check();
  await page.getByRole("checkbox", { name: /^Onion/ }).check();
  await page.getByRole("button", { name: "Clear ticked items (2)" }).click();
  await expect(page.getByRole("checkbox")).toHaveCount(4);
  const href = await page.getByRole("link", { name: "Send on WhatsApp" }).getAttribute("href");
  const text = decodeURIComponent((href ?? "").replace("https://wa.me/?text=", ""));
  expect(text).toBe("Shopping list (FORAGE)\n- Bread: 1 loaf\n- Curd: 1 kg\n- Rice: 5 kg\n- Spinach: 500 g");
  await expect(page.getByTestId("share-text")).toHaveCount(0); // the text shows only when copying fails
  await page.reload(); // ticks and clears survive a reload on this device
  await expect(page.getByRole("checkbox")).toHaveCount(4);
});

/** An account that keeps its own items, as the API does: every change is answered with all of them. */
async function account(page: Page, list: typeof SHOP | typeof SHOP_EMPTY, own: { food: string; category: string | null }[] = []) {
  const kept = { own };
  const key = (food: string) => food.trim().toLowerCase();
  const handlers = await fakeApi(page, {
    "GET /api/me": jsonReply(ANA),
    "GET /api/shopping/all": (route) => replies(shopApi({ ...list, own: kept.own }))["GET /api/shopping/all"](route),
    "POST /api/shopping/items": (route) => {
      const { food } = route.request().postDataJSON() as { food: string };
      if (kept.own.length >= 50) return jsonReply({ detail: "shop_full" }, 409)(route);
      kept.own = [...kept.own, { food, category: null }];
      return jsonReply(kept)(route);
    },
    "DELETE /api/shopping/items": (route) => {
      const gone = (route.request().postDataJSON() as { foods: string[] }).foods.map(key);
      kept.own = kept.own.filter((item) => !gone.includes(key(item.food)));
      return jsonReply(kept)(route);
    },
  });
  return { kept, handlers };
}
const names = (page: Page) => page.locator(".shop__name").allTextContents();
const shared = async (page: Page) => decodeURIComponent((await page.getByRole("link", { name: "Send on WhatsApp" }).getAttribute("href"))!.split("text=")[1]);

test("an own item is added, shared, ticked, still there after a reload, and gone once removed", async ({ page }) => {
  const { kept } = await account(page, SHOP);
  await page.goto("/shopping");
  const field = page.getByLabel("Add something else");
  await field.fill("Salt");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("checkbox", { name: "Salt" })).toBeVisible();
  await expect(field).toHaveValue("");
  await expect(field).toBeFocused();
  await field.fill("Dish soap");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("checkbox")).toHaveCount(8);
  expect((await names(page)).slice(-2)).toEqual(["Salt", "Dish soap"]);
  expect((await shared(page)).split("\n").slice(-3)).toEqual(["- Spinach: 500 g", "- Salt", "- Dish soap"]);
  await page.getByRole("checkbox", { name: "Salt" }).check();
  await expect(page.getByText("1 of 8 in the basket")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("checkbox", { name: "Salt" })).toBeChecked();
  expect((await names(page)).slice(-2)).toEqual(["Dish soap", "Salt"]);
  await page.getByRole("button", { name: "Remove Dish soap" }).click();
  await expect(page.getByRole("checkbox")).toHaveCount(7);
  await expect(page.getByRole("checkbox", { name: "Salt" })).toBeFocused();
  await page.getByRole("button", { name: "Clear ticked items (1)" }).click();
  await expect(page.getByRole("checkbox")).toHaveCount(6);
  expect(kept.own).toEqual([]);
  await field.fill("Salt"); // the same thing again: as new, not ticked and not hidden
  await page.keyboard.press("Enter");
  await expect(page.getByRole("checkbox", { name: "Salt" })).not.toBeChecked();
});

test("a new account can keep a list before it has logged anything", async ({ page }) => {
  await account(page, SHOP_EMPTY);
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/shopping");
    await expect(page.getByRole("heading", { name: "Start by logging what you buy" })).toBeVisible();
    await page.getByLabel("Add something else").fill(`Salt ${width}`);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("checkbox", { name: `Salt ${width}` })).toBeVisible();
    expect(await shared(page)).toContain(`\n- Salt ${width}`);
    expect(await noSideScroll(page)).toBe(true);
  }
});

test("a full list says so, in view above the bars, and keeps what was typed", async ({ page }) => {
  await account(page, SHOP, Array.from({ length: 50 }, (_, i) => ({ food: `Thing ${i + 1}`, category: null })));
  await page.goto("/shopping");
  await page.getByLabel("Add something else").fill("Matches");
  await page.keyboard.press("Enter");
  const alert = page.getByRole("alert");
  await expect(alert).toHaveText(/^You have 50 items of your own/);
  await expect(page.getByLabel("Add something else")).toHaveValue("Matches");
  const bar = (await page.locator(".send").boundingBox())!.y;
  for (const part of [alert, page.getByLabel("Add something else")]) {
    const box = (await part.boundingBox())!;
    expect(box.y).toBeGreaterThan(0);
    expect(box.y + box.height).toBeLessThanOrEqual(bar);
  }
});

test("adding with no connection says so and keeps what was typed, and it goes through once the connection is back", async ({ page, context }) => {
  await account(page, SHOP);
  await page.goto("/shopping");
  const field = page.getByLabel("Add something else");
  await field.fill("Salt");
  await context.setOffline(true);
  await page.unroute("**/api/**"); // the network itself, which is gone
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toHaveText("No connection");
  await expect(field).toHaveValue("Salt");
  await expect(page.getByRole("checkbox")).toHaveCount(6);
  await context.setOffline(false);
  await page.route("**/api/shopping/items", (route) => jsonReply({ own: [{ food: "Salt", category: null }] })(route));
  await field.press("Enter");
  await expect(page.getByRole("checkbox", { name: "Salt" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("the field stays clear of the WhatsApp bar and the tabs when it is reached in a long list", async ({ page }) => {
  await account(page, { ...SHOP, items: SHOP_WORST.items as typeof SHOP.items });
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 700 });
    await page.goto("/shopping");
    const field = page.getByLabel("Add something else");
    await field.focus();
    const box = (await field.boundingBox())!;
    expect(box.y).toBeGreaterThan(0);
    expect(box.y + box.height).toBeLessThanOrEqual((await page.locator(".send").boundingBox())!.y);
  }
});

for (const width of [320, 390, 1440]) {
  test(`the worst realistic data does not break Shopping at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await fakeApi(page, { "GET /api/me": jsonReply(ANA), ...replies(shopApi(SHOP_WORST)) });
    await page.goto("/shopping");
    await expect(page.locator(".item")).toHaveCount(12); // the foods to skip: a laptop names their list by type
    await expect(page.getByRole("checkbox")).toHaveCount(46);
    expect(await noSideScroll(page)).toBe(true);
    const spills = await page.locator(".shop__name, .shop__amount, .item__name, .button, .hint").evaluateAll(
      (els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).webkitLineClamp === "none").map((el) => `${el.className}: ${(el.textContent ?? "").slice(0, 40)} ${el.scrollWidth}>${el.clientWidth}`));
    expect(spills).toEqual([]);
    const small = await page.locator(".shop__row, .button, .icon-button, .shop__add input").evaluateAll((els) => els.filter((el) => Math.min(el.getBoundingClientRect().height, el.getBoundingClientRect().width) < 43.5).map((el) => el.textContent || el.getAttribute("aria-label")));
    expect(small).toEqual([]);
  });
}
