// BUILD_PLAN 5.1: every screen that loads data shows each state in its own block: the heading and the navigation stay,
// the block says what is happening in plain words, nothing runs off the side, and Retry (where there is one) works.
import { expect, test } from "@playwright/test";
import { fakeApi, jsonReply } from "./api";
import { PANTRY_EMPTY, SHOP_EMPTY } from "./fixtures";
import { apiFor, DATA_SCREENS, STATES } from "./states";

for (const screen of DATA_SCREENS) {
  for (const state of STATES) {
    for (const width of [320, 390]) {
      test(`${screen.name}: ${state.name} at ${width} px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await state.before?.(page);
        await fakeApi(page, apiFor(screen, state));
        await page.goto(screen.url);
        await state.after?.(page);

        await expect(page.getByRole("heading", { level: 1, name: screen.heading })).toBeVisible(); // the frame stays
        await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
        if (state.name === "loading") await expect(page.getByRole("status", { name: "Loading" }).first()).toBeVisible();
        else await expect(page.getByRole("heading", { level: 2, name: state.title }).first()).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        const small = await page.locator(".state .button").evaluateAll((els) => els.filter((el) => el.getBoundingClientRect().height < 43.5).map((el) => el.textContent ?? ""));
        expect(small).toEqual([]);
      });
    }
  }
}

test("Retry on an error block loads the screen once the API answers", async ({ page }) => {
  let healthy = false;
  await fakeApi(page, {
    "GET /api/me": jsonReply({ email: "ana@example.invalid", name: "Ana" }),
    "GET /api/shopping/all": (route) => (healthy ? jsonReply({ shopping: SHOP_EMPTY, pantry: PANTRY_EMPTY })(route) : jsonReply({ detail: "server_error" }, 500)(route)),
  });
  await page.goto("/shopping");
  await expect(page.getByRole("heading", { level: 2, name: "This did not load" })).toBeVisible();
  healthy = true;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Start by logging what you buy" })).toBeVisible();
});
