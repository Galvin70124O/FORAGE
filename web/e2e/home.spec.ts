// Home, the kitchen shelf: an empty account can start from its outline; what is past its date comes before what to use
// today; the worst realistic data (break-ui) and a slow answer break nothing.
import { expect, test, type Page } from "@playwright/test";
import { ANA, fakeApi, htmlReply, jsonReply, recordShifts, replies, shifts } from "./api";
import { HOME_ALL, HOME_API, HOME_API_EMPTY, HOME_API_WORST, stock } from "./fixtures";

const noSideScroll = (page: import("@playwright/test").Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const ME = { "GET /api/me": jsonReply(ANA) };

test("an empty account shows an empty shelf, and a food on it opens I bought", async ({ page }) => {
  await recordShifts(page);
  await fakeApi(page, { ...ME, ...replies(HOME_API_EMPTY) });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Your shelf is empty. What did you buy?" })).toBeVisible();
  expect(await shifts(page)).toBeLessThan(0.1); // the good mark for layout shift: loading is a shelf too, but not the same height
  await page.getByRole("main").getByRole("link", { name: "Milk" }).click();
  await expect(page).toHaveURL(/\/bought\?food=Milk$/);
});

test("past its date comes first and is never something to use; then today's food, the money and the shelf", async ({ page }) => {
  await fakeApi(page, { ...ME, ...replies(HOME_API) });
  await page.goto("/");
  const past = page.getByRole("region", { name: "Past its date. Check before using." });
  const today = page.getByRole("region", { name: "Use today: Spinach" });
  const money = page.getByRole("region", { name: "This month" });
  const shelf = page.getByRole("list", { name: "On the shelf" });
  await expect(past).toContainText("Bread");
  await expect(past).not.toContainText(/use today|eat/i);
  await expect(money).toContainText("About ₹70");
  await expect(money).toContainText("₹12,480");
  await expect(shelf.getByRole("listitem").first()).toContainText("Milk"); // one day left: the soonest
  await expect(page.getByText(/It has been 9 days/)).toBeVisible();
  const tops = await Promise.all([past, today, money, shelf].map(async (part) => (await part.boundingBox())!.y));
  expect(tops).toEqual([...tops].sort((a, b) => a - b));
});

for (const width of [320, 390, 1440]) {
  test(`the worst realistic data does not break Home at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await fakeApi(page, { ...ME, ...replies(HOME_API_WORST) });
    await page.goto("/");
    const foods = page.getByRole("main").locator(".item");
    await expect(foods.first()).toBeVisible();
    await page.getByRole("button", { name: "Show all 33" }).click();
    await expect(foods).toHaveCount(33);
    expect(await noSideScroll(page)).toBe(true);
    const spills = await page.locator(".item__name, .item__amount, .days, .tag, .money > *, .due p, .calm, .hero h2, .past__title, .button, .shop__name, .shop__amount").evaluateAll(
      (els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).webkitLineClamp === "none" && getComputedStyle(el).display !== "inline").map((el) => `${el.className}: ${(el.textContent ?? "").slice(0, 40)}`));
    expect(spills).toEqual([]);
    // a long name never bends a shelf: foods side by side stand on one straight plank
    const bent = await page.locator(".shelf").evaluateAll((shelves) => shelves.filter((shelf) => {
      const { display, gridTemplateColumns } = getComputedStyle(shelf);
      const columns = display === "grid" ? gridTemplateColumns.split(" ").length : 1; // a laptop's list: one food to a line
      const planks = [...shelf.querySelectorAll(".plank")].map((plank) => Math.round(plank.getBoundingClientRect().top));
      return new Set(planks).size !== Math.ceil(planks.length / columns);
    }).length);
    expect(bent).toBe(0);
  });
}

/** The empty room after the first food's name, and after its amount: the row must read at a glance. */
const roomBetween = (page: Page) => page.locator(".foods .item:has(.level)").first().evaluate((el) => {
  const wordsEnd = (part: string) => { const words = document.createRange(); words.selectNodeContents(el.querySelector(part)!); return words.getBoundingClientRect().right; };
  const left = (part: string) => el.querySelector(part)!.getBoundingClientRect().left;
  return { nameToAmount: left(".item__amount") - wordsEnd(".item__name"), amountToLevel: left(".level") - wordsEnd(".item__amount") };
});
const expectClose = ({ nameToAmount, amountToLevel }: { nameToAmount: number; amountToLevel: number }) => {
  expect(nameToAmount).toBeLessThan(180);
  expect(amountToLevel).toBeLessThan(140);
};

for (const width of [1440, 1920]) test(`on a laptop each food is one line across at ${width} px, in straight columns, and a food without a level or a date moves nothing`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  const foods = [stock("Milk", "Dairy", "L", 1, "1 litre", 2, "2 litres", 1), { ...stock("Salt", "Spices", "kg", 1, "1 kg", 1, "1 kg", 9), after_purchase: null },
    stock("Rice", "Grains", "kg", 3, "3 kg", 5, "5 kg", null), { ...stock("Tea", "Beverages", "kg", 0.1, "100 g", 1, "1 kg", null), after_purchase: null }];
  await fakeApi(page, { ...ME, ...replies({ "GET /api/home/all": { ...HOME_ALL, pantry: { empty: false, foods } } }) });
  await page.goto("/");
  await expect(page.locator(".level")).toHaveCount(2); // only where it is known
  const edges = (part: string, side: "left" | "right") => page.locator(`.foods ${part}`).evaluateAll((els, edge) => [...new Set(els.map((el) => Math.round(el.getBoundingClientRect()[edge])))], side);
  for (const [part, side] of [[".item__name", "left"], [".item__amount", "left"], [".level", "left"], [":is(.days, .tag)", "left"]] as const) {
    expect(await edges(part, side), part).toHaveLength(1);
  }
  const heights = await page.locator(".foods .item").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height)));
  expect(Math.max(...heights)).toBeLessThan(80);
  // each part's own middle is on one line, the drawing's too: a short one (salt, tea) must not sit lower than a tall one
  const uneven = await page.locator(".foods .item").evaluateAll((els) => els.flatMap((el) => {
    const middle = (box: DOMRect) => (box.top + box.bottom) / 2;
    const row = middle(el.getBoundingClientRect());
    const svg = el.querySelector("svg")!, box = svg.getBoundingClientRect(), shape = svg.getBBox(); // on the drawing's 96 px grid
    const drawing = box.top + ((shape.y + Math.min(shape.y + shape.height, 90)) / 2 / 96) * box.height;
    const parts = [".item__name", ".item__amount", ".level", ":is(.days, .tag)"].map((part) => el.querySelector(part)).filter((part) => part !== null);
    return [drawing, ...parts.map((part) => middle(part.getBoundingClientRect()))].filter((at) => Math.abs(at - row) > 3).map((at) => `${el.textContent}: ${Math.round(at - row)}`);
  }));
  expect(uneven).toEqual([]);
  // the amount and its bar are read with the name, and the row leaves no hole before the shopping list
  expectClose(await roomBetween(page));
  const hole = await page.evaluate(() => document.querySelector(".side")!.getBoundingClientRect().left - document.querySelector(".foods .item")!.getBoundingClientRect().right);
  expect(hole).toBeLessThanOrEqual(40);
});

test("a name of three lines keeps clear of the lines between the foods", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  const foods = ["Organic cold-pressed coconut oil from a small family farm", "Rice"].map((name) => stock(name, "Oil", "kg", 1, "1 kg", 2, "2 kg", 9));
  await fakeApi(page, { ...ME, ...replies({ "GET /api/home/all": { ...HOME_ALL, pantry: { empty: false, foods } } }) });
  await page.goto("/");
  const room = await page.locator(".foods .item:has(.item__name)").first().evaluate((el) => {
    const row = el.getBoundingClientRect(), name = el.querySelector(".item__name")!.getBoundingClientRect();
    return { lines: Math.round(name.height / 24), above: name.top - row.top, below: row.bottom - name.bottom };
  });
  expect(room.lines).toBe(3);
  expect(Math.min(room.above, room.below)).toBeGreaterThanOrEqual(7);
});

test("a quiet day on a laptop is one block: the heading, then the two figures and the reminder in one line under it", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const foods = [{ ...stock("Rice", "Grains", "kg", 3, "3 kg", 5, "5 kg", null), last_check: "2026-12-12" }]; // nothing in the days column
  await fakeApi(page, { ...ME, ...replies({ "GET /api/home/all": { ...HOME_ALL, pantry: { empty: false, foods } } }) });
  await page.goto("/");
  const heading = (await page.getByRole("heading", { name: "Nothing to use up today" }).boundingBox())!;
  const figures = await page.locator(".money > p").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON() as DOMRect));
  const reminder = (await page.locator(".due").boundingBox())!;
  expect(Math.abs(figures[0].x - heading.x)).toBeLessThanOrEqual(1);
  expect(figures[0].y).toBeGreaterThan(heading.y + heading.height);
  expect(Math.abs(figures[1].y - figures[0].y)).toBeLessThanOrEqual(1);
  expect(Math.abs(reminder.y + reminder.height / 2 - (figures[0].y + figures[0].height / 2))).toBeLessThanOrEqual(2);
  expect(reminder.x - (figures[1].x + figures[1].width)).toBeLessThan(80); // beside the figures, not at the far edge
  expectClose(await roomBetween(page)); // with no dates there is more room, and only the bar may take it
});

test("a hundred foods: nine on a phone until asked for, and no sideways scroll", async ({ page }) => {
  const foods = Array.from({ length: 100 }, (_, i) => stock(`Food ${i + 1}`, "Grains", "kg", 1, "1 kg", 1, "1 kg", i));
  await fakeApi(page, { ...ME, ...replies({ "GET /api/home/all": { ...HOME_ALL, pantry: { empty: false, foods } } }) });
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Use today: Food 1" })).toBeVisible();
  await expect(page.getByRole("main").locator(".item")).toHaveCount(8); // and the large one
  await page.getByRole("button", { name: "Show all 100" }).click();
  await expect(page.getByRole("main").locator(".item")).toHaveCount(99);
  expect(await noSideScroll(page)).toBe(true);
});

test("Home keeps its title and says once that it is waking up", async ({ page }) => {
  await fakeApi(page, { ...ME, "GET /api/home/all": htmlReply(200) });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Home" })).toBeAttached();
  await expect(page.getByText("Waking up the kitchen…")).toBeVisible({ timeout: 6000 });
  await expect(page.getByText("Waking up the kitchen…")).toHaveCount(1);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
});
