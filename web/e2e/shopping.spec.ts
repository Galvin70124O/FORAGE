// BUILD_PLAN 2.8: ticked items clear, and the WhatsApp link carries exactly the list on screen; worst-case data (break-ui).
import { expect, test, type Page } from "@playwright/test";
import { ANA, fakeApi, jsonReply } from "./api";
import { SHOP, SHOP_WORST } from "./fixtures";

const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("ticked items clear, and the WhatsApp link carries exactly the list left", async ({ page }) => {
  await fakeApi(page, { "GET /api/me": jsonReply(ANA), "GET /api/shopping": jsonReply(SHOP) });
  await page.goto("/shopping");
  await page.getByRole("checkbox", { name: /^Milk/ }).check();
  await page.getByRole("checkbox", { name: /^Onion/ }).check();
  await page.getByRole("button", { name: "Clear ticked items (2)" }).click();
  await expect(page.getByRole("checkbox")).toHaveCount(4);
  const href = await page.getByRole("link", { name: "Send on WhatsApp" }).getAttribute("href");
  const text = decodeURIComponent((href ?? "").replace("https://wa.me/?text=", ""));
  expect(text).toBe("Shopping list (FORAGE)\n- Bread: 1 loaf\n- Curd: 1 kg\n- Rice: 5 kg\n- Spinach: 500 g");
  await expect(page.getByTestId("share-text")).toHaveText(text);
  await page.reload(); // ticks and clears survive a reload on this device
  await expect(page.getByRole("checkbox")).toHaveCount(4);
});

for (const width of [320, 390]) {
  test(`the worst realistic data does not break Shopping at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await fakeApi(page, { "GET /api/me": jsonReply(ANA), "GET /api/shopping": jsonReply(SHOP_WORST) });
    await page.goto("/shopping");
    await page.getByText(/Skip this week/).click();
    await expect(page.getByRole("checkbox")).toHaveCount(43);
    expect(await noSideScroll(page)).toBe(true);
    const spills = await page.locator(".shop__name, .shop__amount, .skip li, .sharetext, .button, .hint").evaluateAll(
      (els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => `${el.className}: ${(el.textContent ?? "").slice(0, 40)} ${el.scrollWidth}>${el.clientWidth}`));
    expect(spills).toEqual([]);
    const small = await page.locator(".shop__row, .more summary, .button").evaluateAll((els) => els.filter((el) => el.getBoundingClientRect().height < 43.5).map((el) => el.textContent ?? ""));
    expect(small).toEqual([]);
  });
}
