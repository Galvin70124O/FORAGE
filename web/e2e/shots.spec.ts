// `npm run shots`: every screen, light and dark, at 390 and 1440 px, into docs/ui-shots/ (git-ignored).
// Each step of the build adds its screens to SCREENS with the fake API answers that fill them.
import { test } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ANA, fakeApi, htmlReply, jsonReply, type Handler } from "./api";
import { DATA_CHECKS, DATA_PURCHASES, DATA_WORST, BOUGHT, BOUGHT_NEW, BOUGHT_WORST, HOME, HOME_EMPTY, HOME_WORST, LONG_CHOICE, MILK_CHOICE, NEW_CHOICE, PANTRY, PANTRY_WORST, SHOP, SHOP_EMPTY, SHOP_NOT_YET, SHOP_WORST } from "./fixtures";

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../docs/ui-shots");
const SIZES = { "390": { width: 390, height: 844 }, "1440": { width: 1440, height: 900 } };

interface Screen { name: string; url: string; api: Record<string, Handler>; open?: (page: import("@playwright/test").Page) => Promise<void>; wait?: number; lang?: string }

const SIGNED_IN = { "GET /api/me": jsonReply(ANA) };
export const SCREENS: Screen[] = [
  { name: "signin", url: "/", api: { "GET /api/me": jsonReply({ detail: "not_signed_in" }, 401) } },
  { name: "not-allowed", url: "/?signin=not_allowed", api: { "GET /api/me": jsonReply({ detail: "not_signed_in" }, 401) } },
  { name: "waking", url: "/", api: { "GET /api/me": htmlReply(200) }, wait: 3500 },
  { name: "home-first-run", url: "/", api: { ...SIGNED_IN, "GET /api/home": jsonReply(HOME_EMPTY) } },
  { name: "home", url: "/", api: { ...SIGNED_IN, "GET /api/home": jsonReply(HOME) } },
  { name: "home-worst", url: "/", api: { ...SIGNED_IN, "GET /api/home": jsonReply(HOME_WORST) }, open: async (page) => { await page.getByRole("button", { name: /Show all/ }).click(); } },
  { name: "home-waking", url: "/", api: { ...SIGNED_IN, "GET /api/home": htmlReply(200) }, wait: 3800 },
  { name: "home-error", url: "/", api: { ...SIGNED_IN, "GET /api/home": jsonReply({ detail: "server_error" }, 500) } },
  { name: "bought", url: "/bought", api: { ...SIGNED_IN, "GET /api/bought": jsonReply(BOUGHT) } },
  { name: "bought-first-run", url: "/bought", api: { ...SIGNED_IN, "GET /api/bought": jsonReply(BOUGHT_NEW) } },
  { name: "bought-amount", url: "/bought", api: { ...SIGNED_IN, "GET /api/bought": jsonReply(BOUGHT), "GET /api/bought/food": jsonReply(MILK_CHOICE) },
    open: async (page) => { await page.getByRole("button", { name: "Milk" }).click(); await page.getByText("Other amount").click(); } },
  { name: "bought-new-food", url: "/bought", api: { ...SIGNED_IN, "GET /api/bought": jsonReply(BOUGHT), "GET /api/bought/food": jsonReply(NEW_CHOICE) },
    open: async (page) => { await page.getByLabel(/Another food/).fill("Quinoa"); await page.getByRole("button", { name: "Use this food" }).click(); } },
  { name: "bought-repeat-week", url: "/bought", api: { ...SIGNED_IN, "GET /api/bought": jsonReply(BOUGHT) },
    open: async (page) => { await page.getByRole("button", { name: /Repeat last week/ }).click(); } },
  { name: "bought-worst", url: "/bought", api: { ...SIGNED_IN, "GET /api/bought": jsonReply(BOUGHT_WORST), "GET /api/bought/food": jsonReply(LONG_CHOICE) } },
  { name: "bought-worst-form", url: "/bought", api: { ...SIGNED_IN, "GET /api/bought": jsonReply(BOUGHT_WORST), "GET /api/bought/food": jsonReply(LONG_CHOICE) },
    open: async (page) => { await page.getByRole("button", { name: /^Supercali/ }).click(); } },
  { name: "bought-waking", url: "/bought", api: { ...SIGNED_IN, "GET /api/bought": htmlReply(200) }, wait: 3800 },
  { name: "pantry", url: "/pantry", api: { ...SIGNED_IN, "GET /api/pantry": jsonReply(PANTRY) } },
  { name: "pantry-first-run", url: "/pantry", api: { ...SIGNED_IN, "GET /api/pantry": jsonReply({ empty: true, foods: [] }) } },
  { name: "pantry-card", url: "/pantry", api: { ...SIGNED_IN, "GET /api/pantry": jsonReply(PANTRY) },
    open: async (page) => { await page.getByRole("button", { name: "Milk", exact: true }).click(); await page.getByText("Exact amount").click(); } },
  { name: "pantry-queue", url: "/pantry", api: { ...SIGNED_IN, "GET /api/pantry": jsonReply(PANTRY) },
    open: async (page) => { await page.getByRole("button", { name: /Check everything/ }).click(); } },
  { name: "pantry-worst", url: "/pantry", api: { ...SIGNED_IN, "GET /api/pantry": jsonReply(PANTRY_WORST) } },
  { name: "pantry-worst-card", url: "/pantry", api: { ...SIGNED_IN, "GET /api/pantry": jsonReply(PANTRY_WORST) },
    open: async (page) => { await page.getByRole("button", { name: /^Organic cold-pressed/ }).click(); } },
  { name: "pantry-error", url: "/pantry", api: { ...SIGNED_IN, "GET /api/pantry": jsonReply({ detail: "server_error" }, 500) } },
  { name: "shopping", url: "/shopping", api: { ...SIGNED_IN, "GET /api/shopping": jsonReply(SHOP) } },
  { name: "shopping-ticked", url: "/shopping", api: { ...SIGNED_IN, "GET /api/shopping": jsonReply(SHOP) },
    open: async (page) => { await page.getByRole("checkbox", { name: /^Milk/ }).check(); await page.getByRole("checkbox", { name: /^Rice/ }).check(); } },
  { name: "shopping-first-run", url: "/shopping", api: { ...SIGNED_IN, "GET /api/shopping": jsonReply(SHOP_EMPTY) } },
  { name: "shopping-no-check-yet", url: "/shopping", api: { ...SIGNED_IN, "GET /api/shopping": jsonReply(SHOP_NOT_YET) } },
  { name: "shopping-worst", url: "/shopping", api: { ...SIGNED_IN, "GET /api/shopping": jsonReply(SHOP_WORST) } },
  { name: "shopping-waking", url: "/shopping", api: { ...SIGNED_IN, "GET /api/shopping": htmlReply(200) }, wait: 3800 },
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
  { name: "data-error", url: "/data", api: { ...SIGNED_IN, "GET /api/purchases": jsonReply({ detail: "server_error" }, 500), "GET /api/checks": jsonReply([]) } },
  { name: "data-waking", url: "/data", api: { ...SIGNED_IN, "GET /api/purchases": htmlReply(200), "GET /api/checks": htmlReply(200) }, wait: 3800 },
  { name: "more", url: "/", api: SIGNED_IN, open: async (page) => { await page.getByRole("button", { name: "More" }).click(); } },
  { name: "home-hindi", url: "/", api: { ...SIGNED_IN, "GET /api/home": jsonReply(HOME) }, lang: "hi" },
  { name: "more-tamil", url: "/", api: SIGNED_IN, lang: "ta", open: async (page) => { await page.getByRole("button", { name: "மேலும்" }).click(); } },
  { name: "signin-tamil", url: "/", api: { "GET /api/me": jsonReply({ detail: "not_signed_in" }, 401) }, lang: "ta" },
];

for (const screen of SCREENS) {
  for (const theme of ["dark", "light"]) {
    for (const [size, viewport] of Object.entries(SIZES)) {
      test(`@shots ${screen.name} ${theme} ${size}`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.addInitScript((value) => window.localStorage.setItem("forage-theme", value), theme);
        if (screen.lang) await page.addInitScript((value) => window.localStorage.setItem("forage-lang", value), screen.lang);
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
