// BUILD_PLAN 2.7: "check everything" walks the foods, nothing saves before Save, and a double tap saves once; the screen survives the worst data (break-ui).
import { expect, test, type Page } from "@playwright/test";
import { ANA, fakeApi, jsonReply, replies } from "./api";
import { PANTRY, PANTRY_WORST, SHOP, shopApi, stock } from "./fixtures";

const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("check everything saves each food once, only on Save, even when it is double-tapped", async ({ page }) => {
  const saved: { food: string; level: string }[] = [];
  await fakeApi(page, {
    "GET /api/me": jsonReply(ANA), "GET /api/pantry": jsonReply({ ...PANTRY, foods: PANTRY.foods.slice(0, 3) }),
    "POST /api/pantry/check": (route) => { saved.push(route.request().postDataJSON()); return jsonReply({ id: saved.length, left_text: "1 L" }, 201)(route); },
  });
  await page.goto("/pantry");
  await page.getByRole("button", { name: "Check everything (3 foods)" }).click();
  await expect(page.getByText("1 of 3")).toBeVisible();
  const save = page.getByRole("button", { name: /^Save/ });
  await expect(save).toBeDisabled();
  await page.getByRole("radio", { name: "Full" }).check();
  await expect(page.getByText("Not saved yet")).toBeVisible();
  expect(saved).toEqual([]);
  await page.waitForTimeout(500); // the card ignores taps for a moment when it appears
  await save.dblclick(); // a real double tap on one spot
  await expect(page.getByText("2 of 3")).toBeVisible();
  await page.waitForTimeout(600);
  expect(saved.map((row) => row.food)).toEqual(["Milk"]);
  await page.getByRole("radio", { name: "Half" }).check();
  await save.click();
  await expect(page.getByText("3 of 3")).toBeVisible();
  await page.waitForTimeout(500);
  await page.getByRole("radio", { name: "Finished" }).check();
  await save.click();
  await expect(page.getByText("All done: 3 foods checked.")).toBeVisible();
  expect(saved.map((row) => [row.food, row.level])).toEqual([["Milk", "full"], ["Curd", "half"], ["Paneer", "finished"]]);
});

test("the level can be dragged down, and the keyboard moves it too", async ({ page }) => {
  const saved: { food: string; level: string }[] = [];
  await fakeApi(page, {
    "GET /api/me": jsonReply(ANA), "GET /api/pantry": jsonReply(PANTRY),
    "POST /api/pantry/check": (route) => { saved.push(route.request().postDataJSON()); return jsonReply({ id: 1, left_text: "1 L" }, 201)(route); },
  });
  await page.goto("/pantry?food=Milk");
  await expect(page.getByText("Full means 2 L.")).toBeVisible();
  const track = (await page.locator(".gauge__track").boundingBox())!;
  const x = track.x + track.width / 2;
  await page.mouse.move(x, track.y + 28);
  await page.mouse.down();
  await page.mouse.move(x, track.y + track.height * 0.62, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByRole("radio", { name: "Almost empty" })).toBeChecked();
  await page.getByRole("radio", { name: "Almost empty" }).focus();
  await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("radio", { name: "Half" })).toBeChecked();
  expect(saved).toEqual([]);
  await page.getByRole("button", { name: /^Save/ }).click();
  await expect.poll(() => saved.map((row) => [row.food, row.level])).toEqual([["Milk", "half"]]);
});

// Dairy 3 and Grains 2, Fruits 4 and Oils 2, Vegetables 7: two shared rows and one shelf of its own
const SHORT_TYPES = [["Dairy", 3], ["Fruits", 4], ["Grains", 2], ["Oils and other long names of a type", 2], ["Vegetables", 7], ["Snacks", 1]] as const;
for (const { path, width, shared } of [
  { path: "/pantry", width: 1440, shared: true }, { path: "/shopping", width: 1440, shared: true },
  { path: "/pantry", width: 900, shared: false }, { path: "/pantry", width: 390, shared: false },
]) {
  test(`short types ${shared ? "share a row" : "keep a row each"} on ${path} at ${width} px, every food on a straight plank`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const foods = SHORT_TYPES.flatMap(([type, n]) => Array.from({ length: n }, (_, i) => stock(`${type} ${i + 1}`, type, "kg", 1, "1 kg", 1, "1 kg", i + 2)));
    await fakeApi(page, { "GET /api/me": jsonReply(ANA), "GET /api/pantry": jsonReply({ empty: false, foods }),
      ...replies(shopApi({ ...SHOP, enough: foods.map(({ food, category }) => ({ food, category })) }, { empty: false, foods })) });
    await page.goto(path);
    const top = async (name: string) => Math.round((await page.getByRole("list", { name, exact: true }).locator(".plank").first().boundingBox())!.y);
    await expect(page.getByRole("list", { name: "Dairy" })).toBeVisible();
    expect(await top("Dairy") === await top("Grains")).toBe(shared);
    expect(await top("Fruits") === await top("Oils and other long names of a type")).toBe(shared);
    expect(await top("Vegetables")).toBeGreaterThan(await top("Fruits"));
    if (shared) for (const name of ["Dairy", "Fruits"]) { // a shared row is one plank high
      expect(new Set(await page.getByRole("list", { name, exact: true }).locator(".plank").evaluateAll((planks) => planks.map((plank) => Math.round(plank.getBoundingClientRect().top)))).size).toBe(1);
    }
    expect(await noSideScroll(page)).toBe(true);
  });
}

for (const width of [320, 390]) {
  test(`the worst realistic data does not break Pantry at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await fakeApi(page, { "GET /api/me": jsonReply(ANA), "GET /api/pantry": jsonReply(PANTRY_WORST) });
    await page.goto("/pantry");
    const spills = () => page.locator(".choice, .stop, .item__name, .item__amount, .days, .tag, .button, h2, h3, .hint, .result").evaluateAll(
      (els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).webkitLineClamp === "none").map((el) => `${el.className}: ${(el.textContent ?? "").slice(0, 40)} ${el.scrollWidth}>${el.clientWidth}`));
    await expect(page.getByRole("button", { name: "Check everything (33 foods)" })).toBeVisible();
    expect(await noSideScroll(page)).toBe(true);
    expect(await spills()).toEqual([]);
    await page.getByRole("button", { name: /Organic cold-pressed/ }).click();
    await page.getByText("Exact amount").click();
    expect(await noSideScroll(page)).toBe(true);
    expect(await spills()).toEqual([]);
    const small = await page.locator(".form .choice, .form .button, .form input, .form summary").evaluateAll(
      (els) => els.filter((el) => el.getBoundingClientRect().height < 43.5).map((el) => el.textContent || el.tagName));
    expect(small).toEqual([]);
  });
}
