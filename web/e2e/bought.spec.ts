// BUILD_PLAN 2.6: log two foods in a few taps and see them on Home; the screen survives the worst realistic data (break-ui).
import { expect, test, type Page } from "@playwright/test";
import { ANA, down, fakeApi, jsonReply, type Handler } from "./api";
import { BOUGHT, BOUGHT_NEW, BOUGHT_WORST, BREAD_CHOICE, HOME_ALL, LONG_CHOICE, MILK_CHOICE, NEW_CHOICE, SHOP, SHOP_WORST, stock } from "./fixtures";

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
    "GET /api/home/all": (route) => jsonReply({ ...HOME_ALL, pantry: { empty: false,
      foods: saved.map((row) => stock(row.food, null, row.unit, row.quantity, `${row.quantity} ${row.unit}`, row.quantity, "", 4)) } })(route),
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
  for (const food of ["Milk", "Bread"]) await expect(page.getByRole("list", { name: "On the shelf" })).toContainText(food);
});

test("a purchase whose reply was lost is sent again under the same key, even corrected, and the next one gets its own", async ({ page }) => {
  const stored = new Map<string, number>(); // the API saves a key once and corrects its row (tests/test_api_bought.py)
  let lost = false;
  await fakeApi(page, {
    "GET /api/me": jsonReply(ANA), "GET /api/bought": jsonReply(BOUGHT), "GET /api/bought/food": jsonReply(MILK_CHOICE),
    "POST /api/purchases": (route) => {
      const { key, quantity } = route.request().postDataJSON() as { key: string; quantity: number };
      stored.set(key, quantity);
      if (!lost) { lost = true; return down(route); } // saved, and then the phone lost the connection
      return jsonReply({ id: stored.size }, 201)(route);
    },
  });
  await page.goto("/bought");
  await page.getByRole("button", { name: "Milk" }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.getByRole("button", { name: "2 litres" }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved: Milk, 2 litres, ₹60.")).toBeVisible();
  expect([...stored.values()]).toEqual([2]);
  await page.getByRole("button", { name: "Milk" }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved: Milk, 1 litre, ₹60.")).toBeVisible();
  expect([...stored.values()]).toEqual([2, 1]);
});

test("a purchase can't be dated in the future, or with no date at all", async ({ page }) => {
  let sent = 0;
  await page.clock.setFixedTime(new Date("2026-12-15T10:00:00"));
  await fakeApi(page, { "GET /api/me": jsonReply(ANA), "GET /api/bought": jsonReply(BOUGHT), "GET /api/bought/food": jsonReply(MILK_CHOICE),
                        "POST /api/purchases": (route) => { sent += 1; return jsonReply({ id: 1 }, 201)(route); } });
  await page.goto("/bought");
  await page.getByRole("button", { name: "Milk" }).click();
  await page.getByText("Bought on another day?").click();
  for (const [day, words] of [["2026-12-16", "That day has not come yet."], ["", "Choose the day you shopped."]]) {
    await page.getByLabel("Date", { exact: true }).fill(day);
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("alert")).toHaveText(words);
  }
  expect(sent).toBe(0);
});

for (const width of [320, 390]) {
  test(`the worst realistic data does not break I bought at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await fakeApi(page, {
      "GET /api/me": jsonReply(ANA), "GET /api/bought": jsonReply(BOUGHT_WORST), "GET /api/bought/food": jsonReply(LONG_CHOICE),
    });
    await page.goto("/bought");
    await page.getByRole("button", { name: "Repeat last week (12 items)" }).click();
    const spills = () => page.locator(".choice, .tile__name, .scan__text, .recent li, .recent b, .button, .notice, .confirm li, .field, h2").evaluateAll(
      (els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).webkitLineClamp === "none").map((el) => `${el.className}: ${(el.textContent ?? "").slice(0, 40)} ${el.scrollWidth}>${el.clientWidth}`));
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

test("turning a tablet keeps a half-filled form, its focus and its place on screen", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await fakeApi(page, { "GET /api/me": jsonReply(ANA), "GET /api/bought": jsonReply(BOUGHT), "GET /api/bought/food": jsonReply(NEW_CHOICE), "GET /api/shopping": jsonReply(SHOP) });
  await page.goto("/bought");
  await expect(page.getByRole("complementary", { name: "Shopping list" }).getByRole("checkbox")).toHaveCount(6);
  await page.getByLabel(/Another food/).fill("Quinoa");
  await page.getByRole("button", { name: "Use this food" }).click();
  await page.getByText("Other amount").click();
  await page.getByLabel("Amount").fill("3");
  await page.getByLabel("Unit").selectOption("bunch");
  await page.getByLabel("Type of food").selectOption("Grains");
  await page.getByLabel(/Price paid/).fill("118");
  for (const [width, height] of [[820, 1180], [1180, 820]]) {
    await page.setViewportSize({ width, height });
    await expect(page.getByRole("button", { name: /^Scan a bill/ })).toBeVisible({ visible: width > 900 }); // upright: the form alone
    await expect(page.getByLabel("Amount")).toHaveValue("3");
    await expect(page.getByLabel("Unit")).toHaveValue("bunch");
    await expect(page.getByLabel("Type of food")).toHaveValue("Grains");
    await expect(page.getByLabel(/Price paid/)).toHaveValue("118");
    await expect(page.getByLabel(/Price paid/)).toBeFocused();
    expect(await noSideScroll(page)).toBe(true);
  }
});

test("a very long shopping list beside the foods scrolls on its own and pushes nothing off a laptop", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 700 });
  await fakeApi(page, { "GET /api/me": jsonReply(ANA), "GET /api/bought": jsonReply(BOUGHT_WORST), "GET /api/shopping": jsonReply(SHOP_WORST) });
  await page.goto("/bought");
  await expect(page.getByRole("link", { name: "Send on WhatsApp" })).toBeInViewport();
  await expect(page.getByRole("button", { name: /^Scan a bill/ })).toBeInViewport();
  expect(await noSideScroll(page)).toBe(true);
});
