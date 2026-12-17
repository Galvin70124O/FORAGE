// BUILD_PLAN 2.7: "check everything" walks the foods and a double tap saves once; the screen survives the worst data (break-ui).
import { expect, test, type Page } from "@playwright/test";
import { ANA, fakeApi, jsonReply } from "./api";
import { PANTRY, PANTRY_WORST } from "./fixtures";

const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("check everything saves each food once, even when a level is double-tapped", async ({ page }) => {
  const saved: { food: string; level: string }[] = [];
  await fakeApi(page, {
    "GET /api/me": jsonReply(ANA), "GET /api/pantry": jsonReply({ ...PANTRY, foods: PANTRY.foods.slice(0, 3) }),
    "POST /api/pantry/check": (route) => { saved.push(route.request().postDataJSON()); return jsonReply({ id: saved.length, left_text: "1 L" }, 201)(route); },
  });
  await page.goto("/pantry");
  await page.getByRole("button", { name: "Check everything (3 foods)" }).click();
  await expect(page.getByText("1 of 3")).toBeVisible();
  await page.waitForTimeout(500); // the card ignores taps for a moment when it appears
  await page.getByRole("button", { name: "Full", exact: true }).dblclick(); // a real double tap on one spot
  await expect(page.getByText("2 of 3")).toBeVisible();
  await page.waitForTimeout(600);
  expect(saved.map((row) => row.food)).toEqual(["Milk"]);
  await page.getByRole("button", { name: "Half", exact: true }).click();
  await expect(page.getByText("3 of 3")).toBeVisible();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Finished", exact: true }).click();
  await expect(page.getByText("All done: 3 foods checked.")).toBeVisible();
  expect(saved.map((row) => [row.food, row.level])).toEqual([["Milk", "full"], ["Curd", "half"], ["Paneer", "finished"]]);
});

for (const width of [320, 390]) {
  test(`the worst realistic data does not break Pantry at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await fakeApi(page, { "GET /api/me": jsonReply(ANA), "GET /api/pantry": jsonReply(PANTRY_WORST) });
    await page.goto("/pantry");
    const spills = () => page.locator(".choice, .check__amount, .pill, .button, h2, h3, .hint, .check").evaluateAll(
      (els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => `${el.className}: ${(el.textContent ?? "").slice(0, 40)} ${el.scrollWidth}>${el.clientWidth}`));
    await expect(page.getByRole("button", { name: "Check everything (33 foods)" })).toBeVisible();
    expect(await noSideScroll(page)).toBe(true);
    expect(await spills()).toEqual([]);
    await page.getByRole("button", { name: /^Organic cold-pressed/ }).click();
    await page.getByText("Exact amount").click();
    expect(await noSideScroll(page)).toBe(true);
    expect(await spills()).toEqual([]);
    const small = await page.locator(".form .choice, .form .button, .form input, .form summary").evaluateAll(
      (els) => els.filter((el) => el.getBoundingClientRect().height < 43.5).map((el) => el.textContent || el.tagName));
    expect(small).toEqual([]);
  });
}
