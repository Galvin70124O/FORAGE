// BUILD_PLAN 5.1: the states every block has (DESIGN.md), for every screen that loads data. One table feeds both the
// assertions (states.spec.ts) and the screenshots (shots.spec.ts), so what is checked is what is looked at.
import type { Page } from "@playwright/test";
import { ANA, down, htmlReply, jsonReply, type Handler } from "./api";
import { BOUGHT, DATA_CHECKS, DATA_PURCHASES, FOODS, HOME_API, PANTRY, SHOP, shopApi } from "./fixtures";

export interface DataScreen { name: string; url: string; heading: string; ok: Record<string, unknown> }
export const DATA_SCREENS: DataScreen[] = [
  { name: "home", url: "/", heading: "Home", ok: HOME_API },
  { name: "bought", url: "/bought", heading: "I bought", ok: { "GET /api/bought": BOUGHT } },
  { name: "pantry", url: "/pantry", heading: "Pantry check", ok: { "GET /api/pantry": PANTRY } },
  { name: "shopping", url: "/shopping", heading: "Shopping list", ok: shopApi(SHOP) },
  { name: "data", url: "/data", heading: "My data", ok: { "GET /api/purchases": DATA_PURCHASES, "GET /api/checks": DATA_CHECKS, "GET /api/foods": FOODS } },
];

/** My data's Foods tab with the longest name in FOODS_WORST open; it sorts past the first two pages. */
export async function openLongestFood(page: Page): Promise<void> {
  await page.getByRole("tab", { name: "Foods" }).click();
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Show more" }).click();
  await page.getByRole("button", { name: /^Change Organic/ }).click();
  await page.getByLabel("Name", { exact: true }).scrollIntoViewIfNeeded();
}

/** Loads no data, so it has none of the states below, but the phone and keyboard rules hold for it too. */
export const ACCOUNT: DataScreen = { name: "account", url: "/account", heading: "Account", ok: {} };

export type StateName = "loading" | "waking" | "asleep" | "offline" | "error";
export interface StateCase {
  name: StateName;
  /** What the block says, in English. */
  title: string;
  /** What to do to the page before it loads, and how long (in fake time) to let it run afterwards. */
  before?: (page: Page) => Promise<void>;
  after?: (page: Page) => Promise<void>;
  answer: (route: Parameters<Handler>[0]) => Promise<void> | void;
}

const never: Handler = () => new Promise<void>(() => undefined); // a request that is still on its way
const fakeClock = async (page: Page) => { await page.clock.install(); };
/** Let the screen start its request (its timers begin then), and only then move the clock. */
const jumpAhead = (ms: number) => async (page: Page) => {
  await page.getByRole("navigation", { name: "Main" }).waitFor(); // until then "Loading" is the sign-in check's
  await page.getByRole("status", { name: "Loading" }).first().waitFor();
  await page.clock.fastForward(ms);
};
const FOR_WAKING_MS = 3_500, FOR_ASLEEP_MS = 91_000; // resource.ts: waking after 3 s, gives up after 90 s

export const STATES: StateCase[] = [
  { name: "loading", title: "", answer: never },
  { name: "waking", title: "Waking up the kitchen…", answer: htmlReply(200), before: fakeClock, after: jumpAhead(FOR_WAKING_MS) },
  { name: "asleep", title: "Still asleep", answer: htmlReply(200), before: fakeClock, after: jumpAhead(FOR_ASLEEP_MS) },
  { name: "offline", title: "No connection", answer: down,
    before: async (page) => { await page.addInitScript(() => Object.defineProperty(navigator, "onLine", { get: () => false })); } },
  { name: "error", title: "This did not load", answer: jsonReply({ detail: "server_error" }, 500) },
];

/** The fake API for one screen in one state: the person is signed in and every data route answers as the state says. */
export function apiFor(screen: DataScreen, state: StateCase): Record<string, Handler> {
  return { "GET /api/me": jsonReply(ANA), ...Object.fromEntries(Object.keys(screen.ok).map((key) => [key, state.answer])) };
}
