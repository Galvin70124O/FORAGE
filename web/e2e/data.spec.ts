// BUILD_PLAN 2.9: a delete can be undone, importing the same file twice adds nothing the second time, and worst-case rows
// do not break the screen (break-ui).
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ANA, fakeApi, jsonReply, type Handler } from "./api";
import { DATA_CHECKS, DATA_PURCHASES, DATA_WORST, FOODS, FOODS_WORST } from "./fixtures";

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

// ---- A purchase's day and unit --------------------------------------------------------------------------------------
/** Purchases whose PATCH really changes the row; `sent` holds what the page asked for. */
function changeApi() {
  let rows: (typeof DATA_PURCHASES)[number][] = [...DATA_PURCHASES];
  const sent: object[] = [];
  const handlers: Record<string, Handler> = { ...purchasesApi(DATA_PURCHASES), "GET /api/purchases": (route) => jsonReply(rows)(route) };
  for (const { id } of DATA_PURCHASES) handlers[`PATCH /api/purchases/${id}`] = (route) => {
    const change = route.request().postDataJSON() as object;
    sent.push(change);
    rows = rows.map((row) => (row.id === id ? { ...row, ...change } : row));
    return route.fulfill({ status: 204 });
  };
  return { handlers, sent };
}

test("a purchase's day and unit can be corrected, and the focus follows the row to its new place", async ({ page }) => {
  const { handlers, sent } = changeApi();
  await fakeApi(page, handlers);
  await page.goto("/data");
  await page.getByRole("button", { name: /^Change Milk/ }).click();
  await page.getByLabel("Date").fill("2026-11-02");
  await page.getByLabel("Unit").selectOption("ml");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator(".datarow").last()).toContainText("Milk"); // the oldest now, so last
  await expect(page.locator(".datarow").last()).toContainText("2 Nov · 2 ml");
  await expect(page.getByRole("button", { name: /^Change Milk/ })).toBeFocused();
  expect(sent).toEqual([{ date: "2026-11-02", unit: "ml" }]);
});

test("a day that has not come is refused in our words, and a half-typed price does not clear the price", async ({ page }) => {
  const { handlers, sent } = changeApi();
  await fakeApi(page, handlers);
  await page.goto("/data");
  await page.getByRole("button", { name: /^Change Milk/ }).click();
  const tomorrow = await page.evaluate(() => { const day = new Date(); day.setDate(day.getDate() + 1); return day.toLocaleDateString("en-CA"); });
  await page.getByLabel("Date").fill(tomorrow);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("alert")).toHaveText("That day has not come yet.");
  await page.getByLabel("Date").fill("2026-12-10");
  await page.getByLabel("Paid (₹)").press("ControlOrMeta+a");
  await page.getByLabel("Paid (₹)").pressSequentially("-");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByLabel("Paid (₹)")).toBeFocused();
  expect(sent).toEqual([]);
});

// ---- Foods ----------------------------------------------------------------------------------------------------------
/** Foods and purchases in one little kitchen: a new name shows on both, and a name that is taken answers 409. */
function foodsApi(start: object[]): Record<string, Handler> {
  let foods = start as typeof FOODS;
  let rows = DATA_PURCHASES;
  const handlers: Record<string, Handler> = {
    ...purchasesApi(DATA_PURCHASES), "GET /api/foods": (route) => jsonReply(foods)(route), "GET /api/purchases": (route) => jsonReply(rows)(route) };
  for (const food of foods) handlers[`PATCH /api/foods/${food.id}`] = (route) => {
    const change = route.request().postDataJSON() as Partial<(typeof FOODS)[number]>;
    if (foods.some((other) => other.id !== food.id && other.name.toLowerCase() === change.name?.toLowerCase())) return jsonReply({ detail: "conflict" }, 409)(route);
    foods = foods.map((one) => (one.id === food.id ? { ...one, ...change } : one));
    rows = rows.map((row) => (row.food === food.name && change.name ? { ...row, food: change.name } : row));
    return route.fulfill({ status: 204 });
  };
  return handlers;
}
const openFoods = async (page: Page, foods: object[]) => {
  await fakeApi(page, foodsApi(foods));
  await page.goto("/data");
  await page.getByRole("tab", { name: "Foods" }).click();
};

test("a food's name, type and shelf life can be corrected; the name changes in the purchases too", async ({ page }) => {
  await openFoods(page, FOODS);
  await page.getByRole("button", { name: "Change Milk" }).click();
  await page.getByLabel("Name").fill("Oat drink");
  await page.getByLabel("Type of food").selectOption("Other");
  await page.getByLabel("Days it stays good").fill("9");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator(".datarow__food")).toHaveText(["Oat drink", "Onion", "Rice"]);
  await expect(page.locator(".datarow").first()).toContainText("Other · Stays good 9 days");
  await expect(page.getByRole("button", { name: "Change Oat drink" })).toBeFocused();
  await page.getByRole("tab", { name: "Purchases" }).click();
  await expect(page.getByText("Oat drink", { exact: true })).toBeVisible();
  await expect(page.getByText("Milk", { exact: true })).toHaveCount(0);
});

test("the focus follows a renamed food that moves down the list", async ({ page }) => {
  await openFoods(page, FOODS);
  await page.getByRole("button", { name: "Change Milk" }).click();
  await page.getByLabel("Name").fill("Yoghurt");
  await page.getByLabel("Name").press("Enter");
  await expect(page.locator(".datarow__food")).toHaveText(["Onion", "Rice", "Yoghurt"]);
  await expect(page.getByRole("button", { name: "Change Yoghurt" })).toBeFocused();
});

test("a name that is taken is refused and stays typed", async ({ page }) => {
  await openFoods(page, FOODS);
  await page.getByRole("button", { name: "Change Milk" }).click();
  await page.getByLabel("Name").fill("rice");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("alert")).toHaveText("You already have a food called rice. Choose another name.");
  await expect(page.getByLabel("Name")).toHaveValue("rice");
});

test("an empty foods list says so", async ({ page }) => {
  await openFoods(page, []);
  await expect(page.getByRole("tabpanel")).toHaveText("Nothing here yet.");
});

for (const width of [320, 1440]) {
  test(`the worst realistic foods do not break the Foods tab at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openFoods(page, FOODS_WORST);
    for (const shown of [100, FOODS_WORST.length]) { // the long names sort last
      await page.getByRole("button", { name: "Show more" }).click();
      await expect(page.locator(".datarow")).toHaveCount(shown);
    }
    for (const food of ["Supercali", "Organic"]) {
      await page.getByRole("button", { name: new RegExp(`^Change ${food}`) }).click();
      await page.getByLabel("Name", { exact: true }).fill("Rice ".repeat(24));
      await page.getByLabel("Days it stays good").fill("99999");
      await page.getByRole("button", { name: "Save" }).click();
      await expect(page.getByRole("alert")).toBeVisible();
      expect(await noSideScroll(page)).toBe(true);
      const spills = await page.locator(".datarow, .datarow__food, .datarow__meta, .button, .field, .tabs__tab, .error").evaluateAll(
        (els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => `${el.className}: ${(el.textContent ?? "").slice(0, 40)} ${el.scrollWidth}>${el.clientWidth}`));
      expect(spills).toEqual([]);
      const small = await page.locator(".datarow__actions .button, .tabs__tab, .datarow__form :is(.button, input, select)").evaluateAll(
        (els) => els.filter((el) => { const box = el.getBoundingClientRect(); return box.height < 43.5 || box.width < 43.5; }).map((el) => el.outerHTML.slice(0, 80)));
      expect(small).toEqual([]);
    }
  });
}

for (const theme of ["light", "dark"]) test(`axe finds nothing in the Foods tab with a form and an error open, ${theme}`, async ({ page }) => {
  await page.addInitScript((value) => localStorage.setItem("forage-theme", value), theme);
  await openFoods(page, FOODS_WORST.slice(0, 6));
  await page.getByRole("button", { name: /^Change Supercali/ }).click();
  await page.getByLabel("Days it stays good").fill("99999");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
});
