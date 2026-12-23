// BUILD_PLAN 2.9: a delete can be undone, importing the same file twice adds nothing the second time, and worst-case rows
// do not break the screen (break-ui).
import { expect, test, type Page } from "@playwright/test";
import { ANA, fakeApi, jsonReply, type Handler } from "./api";
import { DATA_CHECKS, DATA_PURCHASES, DATA_WORST } from "./fixtures";

const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

/** A little server: deleting removes a row and restoring puts the same rows back, as the real routes do. */
function purchasesApi(start: typeof DATA_PURCHASES): Record<string, Handler> {
  let rows = [...start];
  const handlers: Record<string, Handler> = {
    "GET /api/me": jsonReply(ANA), "GET /api/checks": jsonReply(DATA_CHECKS),
    "GET /api/purchases": (route) => jsonReply(rows)(route),
    "POST /api/data/restore": (route) => { rows = [...start]; return jsonReply({ restored: 1 })(route); },
  };
  for (const row of start) handlers[`DELETE /api/purchases/${row.id}`] = (route) => { rows = rows.filter((r) => r.id !== row.id); return route.fulfill({ status: 204 }); };
  return handlers;
}

for (const theme of ["light", "dark"]) test(`Delete beside a row is the red of the other delete buttons and Change stays green, ${theme}`, async ({ page }) => {
  await page.addInitScript((value) => localStorage.setItem("forage-theme", value), theme);
  await fakeApi(page, { "GET /api/me": jsonReply(ANA), "GET /api/purchases": jsonReply(DATA_PURCHASES), "GET /api/checks": jsonReply(DATA_CHECKS) });
  await page.goto("/data");
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
  const token = (name: string) => page.evaluate((value) => { // the browser's own way of writing the token's colour
    const probe = document.body.appendChild(document.createElement("i"));
    probe.style.color = `var(${value})`;
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  }, name);
  await expect(page.getByRole("button", { name: /^Delete Milk/ })).toHaveCSS("color", await token("--urgent"));
  await expect(page.getByRole("button", { name: /^Change Milk/ })).toHaveCSS("color", await token("--green-text"));
});

test("a deleted purchase comes back with Undo", async ({ page }) => {
  await fakeApi(page, purchasesApi(DATA_PURCHASES));
  await page.goto("/data");
  await page.getByRole("button", { name: /^Delete Milk/ }).click();
  await expect(page.getByText("Milk", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText("Deleted 1 purchase.");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("Milk", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Undo" })).toHaveCount(0);
});

test("importing the same file twice adds nothing the second time", async ({ page }) => {
  let imported = false;
  const report = (added: number | null, skipped: number | null) => ({ kind: "purchases", valid: 1, duplicates: 0, missing: 0, invalid: 0, unified: 0, sample: [], added, skipped });
  await fakeApi(page, { ...purchasesApi(DATA_PURCHASES), "POST /api/data/import": (route) => {
    const { commit } = route.request().postDataJSON() as { commit: boolean };
    if (!commit) return jsonReply(report(null, null))(route);
    const answer = imported ? report(0, 1) : report(1, 0);
    imported = true;
    return jsonReply(answer)(route);
  } });
  await page.goto("/data");
  await page.getByRole("tab", { name: "Files" }).click();
  const file = { name: "rice.csv", mimeType: "text/csv", buffer: Buffer.from("date,food,quantity\n2026-12-01,Rice,5\n") };
  for (const expected of ["Added 1; skipped 0 already there.", "Added 0; skipped 1 already there."]) {
    await page.getByLabel("CSV file").setInputFiles(file);
    await page.getByRole("button", { name: "Upload 1 row" }).click();
    await expect(page.getByRole("status")).toHaveText(expected);
  }
});

for (const width of [320, 390]) {
  test(`the worst realistic rows do not break My data at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await fakeApi(page, purchasesApi(DATA_WORST as never));
    await page.goto("/data");
    await page.getByRole("button", { name: /^Change Organic/ }).click();
    expect(await noSideScroll(page)).toBe(true);
    const spills = await page.locator(".datarow__food, .datarow__meta, .button, .field, .tabs__tab").evaluateAll(
      (els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).webkitLineClamp === "none").map((el) => `${el.className}: ${(el.textContent ?? "").slice(0, 40)} ${el.scrollWidth}>${el.clientWidth}`));
    expect(spills).toEqual([]);
    const small = await page.locator(".datarow__actions .button, .tabs__tab, .datarow__form .button").evaluateAll((els) => els.filter((el) => el.getBoundingClientRect().height < 43.5).map((el) => el.textContent ?? ""));
    expect(small).toEqual([]);
    await page.getByRole("button", { name: /^Delete Supercali/ }).click();
    const undo = page.locator(".undo");
    await expect(undo).toBeVisible();
    const box = await undo.boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= width).toBe(true);
  });
}
