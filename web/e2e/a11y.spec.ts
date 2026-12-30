// BUILD_PLAN 5.3: axe on every screen and state, light and dark, phone and desktop. A violation of any impact fails.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ANA, fakeApi, jsonReply, replies, type Handler } from "./api";
import { apiFor, DATA_SCREENS, openLongestFood, STATES } from "./states";
import { BOUGHT, DATA_CHECKS, DATA_PURCHASES, DATA_WORST, HOME_API, HOME_API_EMPTY, HOME_API_WORST, MILK_CHOICE, PANTRY, PANTRY_WORST, SHOP, SHOP_WORST, shopApi, BOUGHT_WORST, FOODS_WORST, OWN, SHOP_EMPTY, SHOP_OWN } from "./fixtures";

const BILL_ROWS = { date: "2026-12-12", skipped: ["THANK YOU, VISIT AGAIN"], rows: [{ food: "Milk", quantity: 2, unit: "L", total_price: 120 }, { food: "Eggs", quantity: 12, unit: "piece", total_price: 84 }] };
const SIGNED_IN = { "GET /api/me": jsonReply(ANA) };
const SIGNED_OUT = { "GET /api/me": jsonReply({ detail: "not_signed_in" }, 401) };
const SIZES = { phone: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } };

interface Scene { name: string; url: string; api: Record<string, Handler>; before?: (page: Page) => Promise<void>; open?: (page: Page) => Promise<void> }
/** So a scene can't pass without the layout it is there for. */
const laptopShows = (part: string) => async (page: Page) => {
  if (page.viewportSize()!.width === SIZES.desktop.width) await expect(page.locator(part).first()).toBeVisible();
};
const pasteBill = async (page: Page) => {
  await page.getByRole("button", { name: /^Scan a bill/ }).click();
  await page.getByRole("button", { name: "Paste text" }).click();
  await page.getByLabel("Paste a shopping bill").fill("Milk 2 L 120");
  await page.getByRole("button", { name: "Read the text" }).click();
  await page.getByRole("group", { name: "Row 2" }).waitFor();
};
const saveBill = async (page: Page) => { await page.getByRole("button", { name: "Save 2 purchases" }).click(); await page.getByRole("alert").waitFor(); };
const billOf = (date: string) => ({ ...SIGNED_IN, "GET /api/bought": jsonReply(BOUGHT), "POST /api/bills/parse": jsonReply({ ...BILL_ROWS, date }) });
const SCENES: Scene[] = [
  { name: "sign in", url: "/", api: SIGNED_OUT },
  { name: "not allowed", url: "/?signin=not_allowed", api: SIGNED_OUT },
  { name: "home first run", url: "/", api: { ...SIGNED_IN, ...replies(HOME_API_EMPTY) } },
  { name: "home worst case", url: "/", api: { ...SIGNED_IN, ...replies(HOME_API_WORST) } },
  { name: "bought worst case", url: "/bought", api: { ...SIGNED_IN, "GET /api/bought": jsonReply(BOUGHT_WORST) } },
  { name: "pantry worst case", url: "/pantry", api: { ...SIGNED_IN, "GET /api/pantry": jsonReply(PANTRY_WORST) } },
  { name: "shopping worst case", url: "/shopping", api: { ...SIGNED_IN, ...replies(shopApi(SHOP_WORST, PANTRY_WORST)) } },
  { name: "bought beside the shopping list", url: "/bought", api: { ...SIGNED_IN, "GET /api/bought": jsonReply(BOUGHT), "GET /api/shopping": jsonReply(SHOP) }, open: laptopShows(".side .shop__row") },
  { name: "bought beside a worst-case list", url: "/bought", api: { ...SIGNED_IN, "GET /api/bought": jsonReply(BOUGHT_WORST), "GET /api/shopping": jsonReply(SHOP_WORST) }, open: laptopShows(".side .shop__row") },
  { name: "bought beside own items only", url: "/bought", api: { ...SIGNED_IN, "GET /api/bought": jsonReply(BOUGHT), "GET /api/shopping": jsonReply({ ...SHOP_EMPTY, own: OWN }) }, open: laptopShows(".side .shop__row") },
  { name: "pantry shared row", url: "/pantry", api: { ...SIGNED_IN, "GET /api/pantry": jsonReply(PANTRY) }, open: laptopShows(".pair .shelf") },
  { name: "shopping shared row", url: "/shopping", api: { ...SIGNED_IN, "GET /api/pantry": jsonReply(PANTRY), ...replies(shopApi({ ...SHOP, enough: PANTRY.foods })) }, open: laptopShows(".pair .shelf") },
  { name: "my data worst case", url: "/data", api: { ...SIGNED_IN, "GET /api/purchases": jsonReply(DATA_WORST), "GET /api/checks": jsonReply(DATA_CHECKS) } },
  { name: "more sheet", url: "/", api: { ...SIGNED_IN, ...replies(HOME_API) }, open: async (page) => { await page.getByRole("button", { name: "More" }).click(); } },
  { name: "bought amount", url: "/bought", api: { ...SIGNED_IN, "GET /api/bought": jsonReply(BOUGHT), "GET /api/bought/food": jsonReply(MILK_CHOICE) },
    open: async (page) => { await page.getByRole("button", { name: "Milk" }).click(); await page.getByText("Other amount").click(); } },
  { name: "bill photo", url: "/bought", api: { ...SIGNED_IN, "GET /api/bought": jsonReply(BOUGHT) },
    open: async (page) => { await page.getByRole("button", { name: /^Scan a bill/ }).click(); } },
  { name: "bill review", url: "/bought", api: { ...SIGNED_IN, "GET /api/bought": jsonReply(BOUGHT), "POST /api/bills/parse": jsonReply(BILL_ROWS) },
    open: pasteBill },
  { name: "bill from long ago", url: "/bought", api: billOf("2026-01-12"),
    open: async (page) => { await pasteBill(page); await page.getByLabel("Yes, that date is right").waitFor(); await saveBill(page); } },
  { name: "bill date refused", url: "/bought", api: billOf("2026-12-12"),
    open: async (page) => { await pasteBill(page); await page.getByLabel("Date on the bill").fill("2099-01-01"); await saveBill(page); } },
  { name: "shopping own items", url: "/shopping", api: { ...SIGNED_IN, ...replies(shopApi(SHOP_OWN)) },
    open: async (page) => { await page.getByLabel("Add something else").fill("salt"); await page.getByRole("button", { name: "Add", exact: true }).click(); await page.getByRole("alert").waitFor(); } },
  { name: "shopping first run with own items", url: "/shopping", api: { ...SIGNED_IN, ...replies(shopApi({ ...SHOP_EMPTY, own: OWN })) },
    open: async (page) => { await page.getByRole("checkbox", { name: "Salt" }).waitFor(); } },
  { name: "my data foods worst case", url: "/data", api: { ...SIGNED_IN, "GET /api/purchases": jsonReply(DATA_PURCHASES), "GET /api/checks": jsonReply(DATA_CHECKS), "GET /api/foods": jsonReply(FOODS_WORST) },
    open: openLongestFood },
  { name: "my data change a purchase", url: "/data", api: { ...SIGNED_IN, "GET /api/purchases": jsonReply(DATA_PURCHASES), "GET /api/checks": jsonReply(DATA_CHECKS) },
    open: async (page) => { await page.getByRole("button", { name: /^Change/ }).first().click(); await page.getByLabel("Date").waitFor(); } },
  { name: "account", url: "/account", api: SIGNED_IN },
  { name: "account ready to confirm", url: "/account", api: SIGNED_IN,
    open: async (page) => { await page.getByLabel(/Type reset/).fill("reset"); await page.getByLabel(/Type your email/).fill(ANA.email); } },
  { name: "account after reset", url: "/account", api: { ...SIGNED_IN, "POST /api/account/reset": jsonReply({ purchases: 12, checks: 3, foods: 7 }) },
    open: async (page) => { await page.getByLabel(/Type reset/).fill("reset"); await page.getByRole("button", { name: "Reset my account" }).click(); await page.getByRole("link", { name: "Go to Home" }).waitFor(); } },
  { name: "account delete failed", url: "/account", api: { ...SIGNED_IN, "DELETE /api/account": jsonReply({ detail: "server_error" }, 500) },
    open: async (page) => { await page.getByLabel(/Type your email/).fill(ANA.email); await page.getByRole("button", { name: "Delete my account and data" }).click(); await page.getByRole("alert").waitFor(); } },
  { name: "goodbye", url: "/account", api: { ...SIGNED_IN, "DELETE /api/account": (route) => route.fulfill({ status: 204 }) },
    open: async (page) => { await page.getByLabel(/Type your email/).fill(ANA.email); await page.getByRole("button", { name: "Delete my account and data" }).click(); await page.getByRole("link", { name: "Back to sign in" }).waitFor(); } },
  { name: "my data files tab", url: "/data", api: { ...SIGNED_IN, "GET /api/purchases": jsonReply(DATA_PURCHASES), "GET /api/checks": jsonReply(DATA_CHECKS) }, open: async (page) => { await page.getByRole("tab", { name: "Files" }).click(); } },
  ...DATA_SCREENS.map((screen) => ({ name: `${screen.name} filled`, url: screen.url, api: { ...SIGNED_IN, ...Object.fromEntries(Object.entries(screen.ok).map(([key, body]) => [key, jsonReply(body)])) } })),
  ...DATA_SCREENS.flatMap((screen) => STATES.map((state) => ({ name: `${screen.name} ${state.name}`, url: screen.url, api: apiFor(screen, state), before: state.before, open: state.after }))),
];

for (const scene of SCENES) {
  for (const theme of ["dark", "light"]) {
    for (const [size, viewport] of Object.entries(SIZES)) {
      test(`axe: ${scene.name}, ${theme}, ${size}`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.addInitScript((value) => window.localStorage.setItem("forage-theme", value), theme);
        await scene.before?.(page);
        await fakeApi(page, scene.api);
        await page.goto(scene.url);
        await page.waitForTimeout(500);
        if (scene.open) { await scene.open(page); await page.waitForTimeout(400); }
        await page.evaluate(() => document.fonts.ready);
        const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
        expect(violations.map((v) => `${v.impact} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
      });
    }
  }
}
