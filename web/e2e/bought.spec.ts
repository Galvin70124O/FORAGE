// BUILD_PLAN 2.6: log two foods in a few taps and see them on Home; the screen survives the worst realistic data (break-ui).
import { expect, test, type Page } from "@playwright/test";
import { ANA, fakeApi, jsonReply, type Handler } from "./api";
import { BOUGHT, BOUGHT_NEW, BOUGHT_WORST, BREAD_CHOICE, HOME, LONG_CHOICE, MILK_CHOICE, NEW_CHOICE } from "./fixtures";

const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("two purchases logged in a few taps show up on Home", async ({ page }) => {
  const saved: { food: string; quantity: number; unit: string; total_price: number | null }[] = [];
  const choices: Record<string, unknown> = { Milk: MILK_CHOICE, Bread: BREAD_CHOICE };
  const bought: Handler = jsonReply(BOUGHT_NEW);
  await fakeApi(page, {
    "GET /api/me": jsonReply(ANA), "GET /api/bought": bought,
    "GET /api/bought/food": (route) => jsonReply(choices[new URL(route.request().url()).searchParams.get("name") ?? ""])(route),
    "POST /api/purchases": (route) => { saved.push(route.request().postDataJSON()); return jsonReply({ id: saved.length }, 201)(route); },
    // Home answers from what was saved, as the real API would
    "GET /api/home": (route) => jsonReply({ ...HOME, use_first: saved.map((row) => ({ ...HOME.use_first[0], food: row.food, amount: `${row.quantity} ${row.unit}` })) })(route),
  });
  await page.goto("/bought");
  await page.getByRole("button", { name: "Milk" }).click();
  await page.getByRole("button", { name: "2 litres" }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved: Milk, 2 litres, ₹60.")).toBeVisible();
  await page.getByRole("button", { name: "Bread" }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved: Bread, 1 loaf, ₹45.")).toBeVisible();
  expect(saved.map((row) => [row.food, row.quantity, row.unit, row.total_price])).toEqual([["Milk", 2, "L", 60], ["Bread", 1, "loaf", 45]]);

  await page.getByRole("link", { name: "Home" }).first().click();
  const list = page.getByRole("list", { name: "Use first" });
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await expect(list).toContainText("Milk");
  await expect(list).toContainText("Bread");
});

for (const width of [320, 390]) {
  test(`the worst realistic data does not break I bought at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await fakeApi(page, {
      "GET /api/me": jsonReply(ANA), "GET /api/bought": jsonReply(BOUGHT_WORST), "GET /api/bought/food": jsonReply(LONG_CHOICE),
    });
    await page.goto("/bought");
    await page.getByRole("button", { name: "Repeat last week (12 items)" }).click();
    const spills = () => page.locator(".choice, .recent__food, .recent__amount, .recent__meta, .button, .notice, .confirm li, .field").evaluateAll(
      (els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => `${el.className}: ${(el.textContent ?? "").slice(0, 40)} ${el.scrollWidth}>${el.clientWidth}`));
    expect(await noSideScroll(page)).toBe(true);
    expect(await spills()).toEqual([]);

    await page.getByRole("button", { name: "Cancel" }).click();
    await page.getByRole("button", { name: "Supercalifragilisticexpialidociouslongunbrokenfoodname" }).click();
    await expect(page.getByRole("heading", { name: LONG_CHOICE.food })).toBeVisible();
    await page.getByText("Other amount").click();
    await page.getByText("Bought on another day?").click();
    expect(await noSideScroll(page)).toBe(true);
    expect(await spills()).toEqual([]);
    // every control on the form is at least 44 px tall (mobile-native)
    const small = await page.locator(".form .choice, .form .button, .form input, .form select, .form summary").evaluateAll(
      (els) => els.filter((el) => el.getBoundingClientRect().height < 43.5).map((el) => el.textContent || el.tagName));
    expect(small).toEqual([]);
  });
}

test("a food the app has not seen asks for its type and how long it stays good", async ({ page }) => {
  await fakeApi(page, { "GET /api/me": jsonReply(ANA), "GET /api/bought": jsonReply(BOUGHT), "GET /api/bought/food": jsonReply(NEW_CHOICE) });
  await page.goto("/bought");
  await page.getByLabel(/Another food/).fill("Quinoa");
  await page.getByRole("button", { name: "Use this food" }).click();
  await expect(page.getByLabel("Type of food")).toBeVisible();
  await expect(page.getByLabel("Days it stays good")).toHaveValue("7");
});
