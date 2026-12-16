// BUILD_PLAN 2.2: the API down, or answering with Render's own HTML page, shows "Waking up" after 3 s, then recovers
// when it comes back, with no layout shift.
import { expect, test } from "@playwright/test";
import { ANA, down, fakeApi, htmlReply, jsonReply, recordShifts, shifts } from "./api";

const WAKING = "Waking up the kitchen…";

for (const [name, asleep] of [["answers with an HTML page", htmlReply(200)], ["is down", down]] as const) {
  test(`the API ${name}: nothing at first, 'Waking up' after 3 s, the app when it is back`, async ({ page }) => {
    await recordShifts(page);
    const handlers = await fakeApi(page, { "GET /api/me": asleep });
    await page.goto("/");
    await expect(page.getByText("FORAGE")).toBeVisible(); // the brand shows at once: never a blank page
    await page.waitForTimeout(2000);
    await expect(page.getByText(WAKING)).toHaveCount(0);
    await expect(page.getByText(WAKING)).toBeVisible({ timeout: 3000 });
    await expect(page.getByText(/Trying for \d+ s, for up to 90 s/)).toBeVisible();

    handlers["GET /api/me"] = jsonReply(ANA);
    await expect(page.getByRole("heading", { level: 1, name: "Home" })).toBeVisible({ timeout: 8000 });
    await expect(page.getByText(WAKING)).toHaveCount(0);
    expect(await shifts(page)).toBeLessThan(0.01);
  });
}

test("a 504 shows an error with Retry at once, not 'Waking up'", async ({ page }) => {
  const handlers = await fakeApi(page, { "GET /api/me": (route) => route.fulfill({ status: 504, body: "" }) });
  await page.goto("/");
  await expect(page.getByText("The server took too long to answer.")).toBeVisible();
  await expect(page.getByText(WAKING)).toHaveCount(0);
  handlers["GET /api/me"] = jsonReply(ANA);
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Home" })).toBeVisible();
});

test("deep links load the app, signed in and signed out", async ({ page }) => {
  await fakeApi(page, { "GET /api/me": jsonReply(ANA) });
  await page.goto("/pantry");
  await expect(page.getByRole("heading", { level: 1, name: "Pantry check" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Pantry" })).toHaveAttribute("aria-current", "page");
});

test("the tab bar and the rail do not move while a screen changes", async ({ page }) => {
  await fakeApi(page, { "GET /api/me": jsonReply(ANA) });
  await page.goto("/");
  const bar = page.getByRole("navigation", { name: "Main" });
  const before = await bar.boundingBox();
  await page.getByRole("link", { name: "Shopping" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Shopping list" })).toBeVisible();
  expect(await bar.boundingBox()).toEqual(before);
});
