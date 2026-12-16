// BUILD_PLAN 2.3: Chrome finds nothing in the way of installing the app, and an installed app opened with no
// connection says "No connection" itself instead of Chrome's dinosaur page, never showing old kitchen data.
import { expect, test } from "@playwright/test";
import { ANA, down, fakeApi, jsonReply } from "./api";

const controlled = (page: import("@playwright/test").Page) =>
  page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: 15_000 });

test("Chrome reports no installability errors", async ({ page }) => {
  await fakeApi(page, { "GET /api/me": jsonReply(ANA) });
  await page.goto("/");
  await controlled(page);
  const cdp = await page.context().newCDPSession(page);
  const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
  // Playwright's browser context counts as incognito, which Chrome never lets install: not a fault of the app
  expect(installabilityErrors.filter((error) => error.errorId !== "in-incognito")).toEqual([]);
});

test("opened offline, the installed app shows 'No connection', then recovers when the connection returns", async ({ page, context }) => {
  const handlers = await fakeApi(page, { "GET /api/me": jsonReply(ANA) });
  await page.goto("/");
  await controlled(page);
  await page.reload(); // now the worker has seen the built files and kept them
  await expect(page.getByRole("heading", { level: 1, name: "Home" })).toBeVisible();

  handlers["GET /api/me"] = down;
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText("No connection")).toBeVisible();
  await expect(page.getByText(/needs a connection/)).toBeVisible();
  await expect(page.getByText("Waking up the kitchen…")).toHaveCount(0);

  handlers["GET /api/me"] = jsonReply(ANA);
  await context.setOffline(false); // fires the window "online" event: the app asks again by itself
  await expect(page.getByRole("heading", { level: 1, name: "Home" })).toBeVisible({ timeout: 8000 });
});
