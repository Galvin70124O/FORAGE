// Home, the kitchen shelf: an empty account can start from its outline; what is past its date comes before what to use
// today; the worst realistic data (break-ui) and a slow answer break nothing.
import { expect, test } from "@playwright/test";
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
  const money = page.getByRole("region", { name: "thrown away this month" });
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

test("on a laptop each food is one line across, in straight columns, and a food without a level or a date moves nothing", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  const foods = [stock("Milk", "Dairy", "L", 1, "1 litre", 2, "2 litres", 1), { ...stock("Salt", "Spices", "kg", 1, "1 kg", 1, "1 kg", 9), after_purchase: null },
    stock("Rice", "Grains", "kg", 3, "3 kg", 5, "5 kg", null), { ...stock("Tea", "Beverages", "kg", 0.1, "100 g", 1, "1 kg", null), after_purchase: null }];
  await fakeApi(page, { ...ME, ...replies({ "GET /api/home/all": { ...HOME_ALL, pantry: { empty: false, foods } } }) });
  await page.goto("/");
  await expect(page.locator(".level")).toHaveCount(2); // only where it is known
  const edges = (part: string, side: "left" | "right") => page.locator(`.foods ${part}`).evaluateAll((els, edge) => [...new Set(els.map((el) => Math.round(el.getBoundingClientRect()[edge])))], side);
  for (const [part, side] of [[".item__name", "left"], [".item__amount", "right"], [".level", "left"], [":is(.days, .tag)", "left"]] as const) {
    expect(await edges(part, side), part).toHaveLength(1);
  }
  const heights = await page.locator(".foods .item").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height)));
  expect(Math.max(...heights)).toBeLessThan(80);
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
