// Turning a tablet crosses 900 px, where the phone layout becomes the laptop's. Nothing half-typed may be lost, on any
// screen with a form. (I bought's own form, with its focus and place on screen: bought.spec.ts.)
import { expect, test, type Locator, type Page } from "@playwright/test";
import { ANA, fakeApi, jsonReply } from "./api";
import { BOUGHT, DATA_CHECKS, DATA_PURCHASES, PANTRY } from "./fixtures";

const API = {
  "GET /api/me": jsonReply(ANA), "GET /api/bought": jsonReply(BOUGHT), "GET /api/pantry": jsonReply(PANTRY),
  "GET /api/purchases": jsonReply(DATA_PURCHASES), "GET /api/checks": jsonReply(DATA_CHECKS),
  "POST /api/bills/parse": jsonReply({ skipped: [], rows: [{ food: "Milk", quantity: 2, unit: "L", total_price: 120 }, { food: "Eggs", quantity: 12, unit: "piece", total_price: 84 }] }),
};

interface Form { name: string; url: string; typed: string; field: (page: Page) => Promise<Locator> }
const FORMS: Form[] = [
  { name: "a pantry check's exact amount", url: "/pantry?food=Milk", typed: "1.25", field: async (page) => {
    await page.getByText("Exact amount").click();
    return page.locator("details[open] input").first();
  } },
  { name: "the third food of a full pantry check", url: "/pantry", typed: "0.2", field: async (page) => {
    await page.getByRole("button", { name: /^Check everything/ }).click();
    for (let i = 0; i < 2; i += 1) await page.getByRole("button", { name: "Skip this food" }).click();
    await page.getByText("Exact amount").click();
    return page.locator("details[open] input").first();
  } },
  { name: "a corrected bill row", url: "/bought", typed: "Duck eggs", field: async (page) => {
    await page.getByRole("button", { name: /^Scan a bill/ }).click();
    await page.getByRole("button", { name: "Paste text" }).click();
    await page.getByLabel("Paste a shopping bill").fill("Milk 2 L 120");
    await page.getByRole("button", { name: "Read the text" }).click();
    return page.getByRole("group", { name: "Row 2" }).locator(".bill__name input");
  } },
  { name: "a row being changed in My data", url: "/data", typed: "4.5", field: async (page) => {
    await page.getByRole("button", { name: /^Change Rice/ }).click();
    return page.locator(".datarow__form input").first();
  } },
  { name: "the typed word for Reset", url: "/account", typed: "rese", field: async (page) => page.getByLabel(/Type reset/) },
];

for (const { name, url, typed, field } of FORMS) {
  test(`turning a tablet keeps ${name}`, async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 820 });
    await fakeApi(page, API);
    await page.goto(url);
    const input = await field(page);
    await input.fill(typed);
    await input.evaluate((el) => el.setAttribute("data-typed", "")); // the very same field, not a new one like it
    for (const [width, height] of [[820, 1180], [1180, 820]]) {
      await page.setViewportSize({ width, height });
      await expect(page.locator(".shell--wide")).toHaveCount(width > 900 ? 1 : 0);
      await expect(page.locator("[data-typed]")).toBeVisible();
      await expect(page.locator("[data-typed]")).toHaveValue(typed);
    }
  });
}
