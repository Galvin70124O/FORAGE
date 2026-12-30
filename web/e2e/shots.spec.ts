// `npm run shots`: every screen, light and dark, at 390 and 1440 px, into docs/ui-shots/ (git-ignored).
// Each step of the build adds its screens to SCREENS with the fake API answers that fill them.
import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { apiFor, DATA_SCREENS, openLongestFood, STATES } from "./states";
import { ANA, fakeApi, htmlReply, jsonReply, replies, type Handler } from "./api";
import { DATA_CHECKS, DATA_PURCHASES, DATA_WORST, BOUGHT, BOUGHT_NEW, BOUGHT_WORST, HOME_API, HOME_API_EMPTY, HOME_API_WORST, LONG_CHOICE, MILK_CHOICE, NEW_CHOICE, PANTRY, PANTRY_WORST, SHOP, SHOP_EMPTY, SHOP_NOT_YET, SHOP_WORST, shopApi, FOODS, FOODS_WORST, OWN, SHOP_OWN } from "./fixtures";

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../docs/ui-shots");
const DESKTOP = Number(process.env.SHOT_WIDTH ?? 1440); // SHOT_WIDTH=1280 for a smaller laptop
const SIZES = { "390": { width: 390, height: 844 }, [DESKTOP]: { width: DESKTOP, height: 900 } };

interface Screen { name: string; url: string; api: Record<string, Handler>; before?: (page: import("@playwright/test").Page) => Promise<void>; open?: (page: import("@playwright/test").Page) => Promise<void>; wait?: number; lang?: string }

const SIGNED_IN = { "GET /api/me": jsonReply(ANA) };
const BILL_READING = {
  text: "MILK 2L 120.00\nEGGS X12 84.00\nBREAD 45.00", warnings: [], skipped: ["SAMPLE KIRANA STORE", "THANK YOU, VISIT AGAIN"],
  rows: [{ food: "Milk", quantity: 2, unit: "L", total_price: 120 }, { food: "Eggs", quantity: 12, unit: "piece", total_price: 84 },
         { food: "Bread", quantity: 1, unit: "unit", total_price: 45 }],
};
const BILL_WORST = {
  skipped: ["GSTIN 33AAACR5055K1ZK  FSSAI 12418012000123  INVOICE NO. CHN/2026-27/00048213  CASHIER: SELVARAJ  TILL 04  ".repeat(2)],
  rows: [{ food: "Aashirvaad Shudh Chakki Whole Wheat Atta Multigrain Family Pack With Extra Fibre", quantity: 10000, unit: "piece", total_price: 9999999 },
         { food: "Ü", quantity: 0.25, unit: "kg", total_price: null }, { food: "", quantity: 1, unit: "unit", total_price: 0 }],
};
async function openBill(page: Page) { await page.getByRole("button", { name: /^Scan a bill/ }).click(); }
async function choosePhoto(page: Page) { await openBill(page); await page.getByLabel("Upload a photo of the bill").setInputFiles("../tests/fixtures/bills/plain.jpg"); await page.getByRole("img", { name: "The bill photo" }).waitFor(); }
async function pasteBill(page: Page) {
  await openBill(page); await page.getByRole("button", { name: "Paste text" }).click();
  await page.getByLabel("Paste a shopping bill").fill("MILK 2L 120.00"); await page.getByRole("button", { name: "Read the text" }).click();
  await page.getByRole("group", { name: "Row 1" }).waitFor();
}
async function deleteAccount(page: Page) { await page.getByLabel(/Type your email/).fill(ANA.email); await page.getByRole("button", { name: "Delete my account and data" }).click(); }
const BUYING = { ...SIGNED_IN, "GET /api/bought": jsonReply(BOUGHT), "GET /api/shopping": jsonReply(SHOP) };
/** On a laptop the shopping list stands beside I bought until a food is picked: a picture without it is not what people see. */
async function laptopList(page: Page) { if (page.viewportSize()!.width >= 900) await expect(page.locator(".side .shop__row").first()).toBeVisible(); }
export const SCREENS: Screen[] = [
  { name: "signin", url: "/", api: { "GET /api/me": jsonReply({ detail: "not_signed_in" }, 401) } },
  { name: "not-allowed", url: "/?signin=not_allowed", api: { "GET /api/me": jsonReply({ detail: "not_signed_in" }, 401) } },
  { name: "waking", url: "/", api: { "GET /api/me": htmlReply(200) }, wait: 3500 },
  { name: "home-first-run", url: "/", api: { ...SIGNED_IN, ...replies(HOME_API_EMPTY) } },
  { name: "home", url: "/", api: { ...SIGNED_IN, ...replies(HOME_API) } },
  { name: "home-worst", url: "/", api: { ...SIGNED_IN, ...replies(HOME_API_WORST) }, open: async (page) => { await page.getByRole("button", { name: /Show all/ }).click(); await page.evaluate(() => window.scrollTo(0, 0)); } },
  { name: "bought", url: "/bought", api: BUYING, open: laptopList },
  { name: "bought-first-run", url: "/bought", api: { ...SIGNED_IN, "GET /api/bought": jsonReply(BOUGHT_NEW), "GET /api/shopping": jsonReply(SHOP_EMPTY) } },
  { name: "bought-own-only", url: "/bought", api: { ...SIGNED_IN, "GET /api/bought": jsonReply(BOUGHT_NEW), "GET /api/shopping": jsonReply({ ...SHOP_EMPTY, own: OWN }) }, open: laptopList },
  { name: "bought-amount", url: "/bought", api: { ...BUYING, "GET /api/bought/food": jsonReply(MILK_CHOICE) },
    open: async (page) => { await page.getByRole("button", { name: "Milk" }).click(); await page.getByText("Other amount").click(); } },
  { name: "bought-new-food", url: "/bought", api: { ...BUYING, "GET /api/bought/food": jsonReply(NEW_CHOICE) },
    open: async (page) => { await page.getByLabel(/Another food/).fill("Quinoa"); await page.getByRole("button", { name: "Use this food" }).click(); } },
  { name: "bought-repeat-week", url: "/bought", api: BUYING,
    open: async (page) => { await page.getByRole("button", { name: /Repeat last week/ }).click(); } },
  { name: "bought-worst", url: "/bought", api: { ...SIGNED_IN, "GET /api/bought": jsonReply(BOUGHT_WORST), "GET /api/shopping": jsonReply(SHOP_WORST), "GET /api/bought/food": jsonReply(LONG_CHOICE) }, open: laptopList },
  { name: "bought-worst-form", url: "/bought", api: { ...SIGNED_IN, "GET /api/bought": jsonReply(BOUGHT_WORST), "GET /api/shopping": jsonReply(SHOP_WORST), "GET /api/bought/food": jsonReply(LONG_CHOICE) },
    open: async (page) => { await page.getByRole("button", { name: /^Supercali/ }).click(); } },
  { name: "pantry", url: "/pantry", api: { ...SIGNED_IN, "GET /api/pantry": jsonReply(PANTRY) } },
  { name: "pantry-first-run", url: "/pantry", api: { ...SIGNED_IN, "GET /api/pantry": jsonReply({ empty: true, foods: [] }) } },
  { name: "pantry-card", url: "/pantry", api: { ...SIGNED_IN, "GET /api/pantry": jsonReply(PANTRY) },
    open: async (page) => { await page.getByRole("button", { name: /^Milk/ }).click(); await page.getByText("Exact amount").click(); } },
  { name: "pantry-queue", url: "/pantry", api: { ...SIGNED_IN, "GET /api/pantry": jsonReply(PANTRY) },
    open: async (page) => { await page.getByRole("button", { name: /Check everything/ }).click(); } },
  { name: "pantry-worst", url: "/pantry", api: { ...SIGNED_IN, "GET /api/pantry": jsonReply(PANTRY_WORST) } },
  { name: "pantry-worst-card", url: "/pantry", api: { ...SIGNED_IN, "GET /api/pantry": jsonReply(PANTRY_WORST) },
    open: async (page) => { await page.getByRole("button", { name: /Organic cold-pressed/ }).first().click(); } },
  { name: "shopping", url: "/shopping", api: { ...SIGNED_IN, ...replies(shopApi(SHOP)) } },
  { name: "shopping-ticked", url: "/shopping", api: { ...SIGNED_IN, ...replies(shopApi(SHOP)) },
    open: async (page) => { await page.getByRole("checkbox", { name: /^Milk/ }).check(); await page.getByRole("checkbox", { name: /^Rice/ }).check(); } },
  { name: "shopping-first-run", url: "/shopping", api: { ...SIGNED_IN, ...replies(shopApi(SHOP_EMPTY)) } },
  { name: "shopping-no-check-yet", url: "/shopping", api: { ...SIGNED_IN, ...replies(shopApi(SHOP_NOT_YET)) } },
  { name: "shopping-worst", url: "/shopping", api: { ...SIGNED_IN, ...replies(shopApi(SHOP_WORST)) } },
  { name: "shopping-own", url: "/shopping", api: { ...SIGNED_IN, ...replies(shopApi(SHOP_OWN)) },
    open: async (page) => { await page.getByRole("checkbox", { name: "Dish soap" }).check(); await page.getByLabel("Add something else").fill("salt"); await page.getByRole("button", { name: "Add", exact: true }).click(); await page.getByRole("alert").waitFor(); } },
  { name: "shopping-own-first-run", url: "/shopping", api: { ...SIGNED_IN, ...replies(shopApi({ ...SHOP_EMPTY, own: OWN })) } },
  { name: "data-foods", url: "/data", api: { ...SIGNED_IN, "GET /api/purchases": jsonReply(DATA_PURCHASES), "GET /api/checks": jsonReply(DATA_CHECKS), "GET /api/foods": jsonReply(FOODS) },
    open: async (page) => { await page.getByRole("tab", { name: "Foods" }).click(); await page.getByRole("button", { name: /^Change/ }).first().click(); } },
  { name: "data-foods-worst", url: "/data", api: { ...SIGNED_IN, "GET /api/purchases": jsonReply(DATA_PURCHASES), "GET /api/checks": jsonReply(DATA_CHECKS), "GET /api/foods": jsonReply(FOODS_WORST) },
    open: async (page) => { await openLongestFood(page); } },
  { name: "data-foods-empty", url: "/data", api: { ...SIGNED_IN, "GET /api/purchases": jsonReply(DATA_PURCHASES), "GET /api/checks": jsonReply(DATA_CHECKS), "GET /api/foods": jsonReply([]) },
    open: async (page) => { await page.getByRole("tab", { name: "Foods" }).click(); } },
  { name: "bill-old", url: "/bought", api: { ...BUYING, "POST /api/bills/parse": jsonReply({ ...BILL_READING, date: "2026-01-12" }) },
    open: async (page) => { await pasteBill(page); await page.getByRole("button", { name: "Save 3 purchases" }).click(); await page.getByRole("alert").waitFor(); } },
  { name: "data", url: "/data", api: { ...SIGNED_IN, "GET /api/purchases": jsonReply(DATA_PURCHASES), "GET /api/checks": jsonReply(DATA_CHECKS) } },
  { name: "data-checks", url: "/data", api: { ...SIGNED_IN, "GET /api/purchases": jsonReply(DATA_PURCHASES), "GET /api/checks": jsonReply(DATA_CHECKS) },
    open: async (page) => { await page.getByRole("tab", { name: "Pantry checks" }).click(); } },
  { name: "data-change", url: "/data", api: { ...SIGNED_IN, "GET /api/purchases": jsonReply(DATA_PURCHASES), "GET /api/checks": jsonReply(DATA_CHECKS) },
    open: async (page) => { await page.getByRole("button", { name: /^Change Milk/ }).click(); } },
  { name: "data-undo", url: "/data", api: { ...SIGNED_IN, "GET /api/purchases": jsonReply(DATA_PURCHASES), "GET /api/checks": jsonReply(DATA_CHECKS), "DELETE /api/purchases/2": (route) => route.fulfill({ status: 204 }) },
    open: async (page) => { await page.getByRole("button", { name: /^Delete Milk/ }).click(); } },
  { name: "data-files", url: "/data", api: { ...SIGNED_IN, "GET /api/purchases": jsonReply(DATA_PURCHASES), "GET /api/checks": jsonReply(DATA_CHECKS) },
    open: async (page) => { await page.getByRole("tab", { name: "Files" }).click(); } },
  { name: "data-first-run", url: "/data", api: { ...SIGNED_IN, "GET /api/purchases": jsonReply([]), "GET /api/checks": jsonReply([]) } },
  { name: "data-worst", url: "/data", api: { ...SIGNED_IN, "GET /api/purchases": jsonReply(DATA_WORST), "GET /api/checks": jsonReply([]), "DELETE /api/purchases/2": (route) => route.fulfill({ status: 204 }) },
    open: async (page) => { await page.getByRole("button", { name: /^Change Organic/ }).click(); await page.getByRole("button", { name: /^Delete Supercali/ }).click(); } },
  { name: "bill-photo", url: "/bought", api: BUYING, open: openBill },
  { name: "bill-preview", url: "/bought", api: BUYING, open: choosePhoto },
  { name: "bill-reading", url: "/bought", api: { ...BUYING, "POST /api/bills/read": () => new Promise<void>(() => {}) },
    open: async (page) => { await choosePhoto(page); await page.getByRole("button", { name: "Read the bill" }).click(); } },
  { name: "bill-review", url: "/bought", api: { ...BUYING, "POST /api/bills/read": jsonReply(BILL_READING) },
    open: async (page) => { await choosePhoto(page); await page.getByRole("button", { name: "Read the bill" }).click(); await page.getByRole("group", { name: "Row 3" }).waitFor(); } },
  { name: "bill-refused", url: "/bought", api: { ...BUYING, "POST /api/bills/read": jsonReply({ detail: "busy" }, 429) },
    open: async (page) => { await choosePhoto(page); await page.getByRole("button", { name: "Read the bill" }).click(); await page.getByRole("alert").waitFor(); } },
  { name: "bill-saved-part", url: "/bought", api: { ...BUYING, "POST /api/bills/parse": jsonReply(BILL_READING),
    "POST /api/purchases": (route) => route.request().postDataJSON().food === "Eggs" ? jsonReply({ detail: "server_error" }, 500)(route) : jsonReply({ id: 1 }, 201)(route) },
    open: async (page) => { await pasteBill(page); await page.getByRole("button", { name: "Save 3 purchases" }).click(); await page.getByRole("alert").waitFor(); } },
  { name: "bill-worst", url: "/bought", api: { ...BUYING, "POST /api/bills/parse": jsonReply(BILL_WORST) }, open: pasteBill },
  { name: "account", url: "/account", api: SIGNED_IN },
  { name: "account-confirm", url: "/account", api: SIGNED_IN,
    open: async (page) => { await page.getByLabel(/Type reset/).fill("reset"); await page.getByLabel(/Type your email/).fill(ANA.email); } },
  { name: "account-reset", url: "/account", api: { ...SIGNED_IN, "POST /api/account/reset": jsonReply({ purchases: 12, checks: 3, foods: 7 }) },
    open: async (page) => { await page.getByLabel(/Type reset/).fill("reset"); await page.getByRole("button", { name: "Reset my account" }).click(); await page.getByRole("link", { name: "Go to Home" }).waitFor(); } },
  { name: "account-failed", url: "/account", api: { ...SIGNED_IN, "DELETE /api/account": jsonReply({ detail: "server_error" }, 500) }, open: async (page) => { await deleteAccount(page); await page.getByRole("alert").waitFor(); } },
  { name: "account-goodbye", url: "/account", api: { ...SIGNED_IN, "DELETE /api/account": (route) => route.fulfill({ status: 204 }) },
    open: async (page) => { await deleteAccount(page); await page.getByRole("link", { name: "Back to sign in" }).waitFor(); } },
  { name: "account-worst", url: "/account", api: { "GET /api/me": jsonReply({ email: "bartholomew.fitzgerald@northwind-industries-holdings.example.com", name: "Bartholomew" }) } },
  { name: "account-tamil", url: "/account", api: SIGNED_IN, lang: "ta" },
  { name: "account-hindi", url: "/account", api: SIGNED_IN, lang: "hi" },
  { name: "more", url: "/", api: { ...SIGNED_IN, ...replies(HOME_API) }, open: async (page) => { await page.getByRole("button", { name: "More" }).click(); } },
  { name: "home-hindi", url: "/", api: { ...SIGNED_IN, ...replies(HOME_API) }, lang: "hi" },
  { name: "more-tamil", url: "/", api: { ...SIGNED_IN, ...replies(HOME_API) }, lang: "ta", open: async (page) => { await page.getByRole("button", { name: "மேலும்" }).click(); } },
  { name: "signin-tamil", url: "/", api: { "GET /api/me": jsonReply({ detail: "not_signed_in" }, 401) }, lang: "ta" },
];

// BUILD_PLAN 5.1: loading, waking, still asleep, offline and error for every screen that loads data (e2e/states.ts).
for (const screen of DATA_SCREENS) {
  for (const state of STATES) {
    SCREENS.push({ name: `state-${screen.name}-${state.name}`, url: screen.url, api: apiFor(screen, state), before: state.before, open: state.after, wait: 300 });
  }
}

for (const screen of SCREENS) {
  for (const theme of ["dark", "light"]) {
    for (const [size, viewport] of Object.entries(SIZES)) {
      test(`@shots ${screen.name} ${theme} ${size}`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.addInitScript((value) => window.localStorage.setItem("forage-theme", value), theme);
        if (screen.lang) await page.addInitScript((value) => window.localStorage.setItem("forage-lang", value), screen.lang);
        await screen.before?.(page);
        await fakeApi(page, screen.api);
        await page.goto(screen.url);
        await page.waitForTimeout(screen.wait ?? 500);
        if (screen.open) { await screen.open(page); await page.waitForTimeout(400); } // let the sheet settle
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: path.join(OUT, `${screen.name}-${theme}-${size}.png`) });
      });
    }
  }
}
