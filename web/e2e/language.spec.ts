// BUILD_PLAN 2.4: switch to Tamil, reload, still Tamil, set in a real Tamil typeface and nothing breaks at 320 px.
import { expect, test } from "@playwright/test";
import { ANA, fakeApi, jsonReply } from "./api";

const noContent = (route: import("@playwright/test").Route) => route.fulfill({ status: 204 });

test("Tamil: chosen in More, kept after a reload, drawn in Noto Sans Tamil, and the shell still fits", async ({ page }) => {
  const saved: unknown[] = [];
  await fakeApi(page, {
    "GET /api/me": jsonReply(ANA),
    "GET /api/settings": jsonReply({ lang: "en" }),
    "PUT /api/settings/lang": (route) => { saved.push(route.request().postDataJSON()); return noContent(route); },
  });
  await page.goto("/");
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: "தமிழ்" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "முகப்பு" })).toBeVisible();
  expect(saved).toEqual([{ lang: "ta" }]);

  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "முகப்பு" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "ta");

  const drawnIn = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter((face) => face.status === "loaded").map((face) => face.family);
  });
  expect(drawnIn.join(" ")).toContain("Noto Sans Tamil");

  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test("Hindi reads in Devanagari type", async ({ page }) => {
  await fakeApi(page, { "GET /api/me": jsonReply(ANA), "GET /api/settings": jsonReply({ lang: "hi" }) });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "होम" })).toBeVisible();
  const drawnIn = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter((face) => face.status === "loaded").map((face) => face.family);
  });
  expect(drawnIn.join(" ")).toContain("Noto Sans Devanagari");
});
