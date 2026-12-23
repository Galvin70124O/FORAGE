// BUILD_PLAN 4.3: More > Account. Reset my account empties the kitchen and keeps the person signed in; Delete my account
// and data ends on a goodbye screen. Each names what goes, and each waits for a typed confirmation.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { ANA, down, fakeApi, jsonReply, replies, type Handler } from "./api";
import { HOME_API_EMPTY } from "./fixtures";

const LONG_EMAIL = "bartholomew.fitzgerald@northwind-industries-holdings.example.com";

async function openAccount(page: Page, handlers: Record<string, Handler> = {}, person = ANA) {
  await fakeApi(page, { "GET /api/me": jsonReply(person), ...replies(HOME_API_EMPTY), ...handlers });
  await page.goto("/");
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("link", { name: "Account" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Account" })).toBeVisible();
}

/** On screen and not under the fixed tab bar. */
const seen = (target: Locator) => target.evaluate((el) => {
  const box = el.getBoundingClientRect();
  return box.bottom <= window.innerHeight && el.contains(document.elementFromPoint(box.left + box.width / 2, box.bottom - 4));
});

/** The shopping list's ticks kept on this device. */
const marks = (page: Page) => page.evaluate(() => Object.keys(window.localStorage).filter((key) => key.startsWith("forage-shop-")));

test("each action names what goes and what stays", async ({ page }) => {
  await openAccount(page);
  const reset = page.getByRole("region", { name: "Reset my account" });
  await expect(reset).toContainText("every purchase, pantry check and food");
  await expect(reset).toContainText("You stay signed in");
  const remove = page.getByRole("region", { name: "Delete my account and data" });
  await expect(remove).toContainText("your sign-in and settings");
  await expect(remove).toContainText("cannot be undone");
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByRole("button", { name: "More" })).toHaveAttribute("aria-current", "page");
});

test("reset waits for the word, sends it once, and leaves an empty Home with the same login", async ({ page }) => {
  const sent: unknown[] = [];
  await page.addInitScript(() => window.localStorage.setItem("forage-shop-2026-12-17", JSON.stringify({ ticked: [], cleared: ["Milk"] })));
  await openAccount(page, {
    "POST /api/account/reset": async (route) => {
      sent.push(route.request().postDataJSON());
      await new Promise((done) => setTimeout(done, 150)); // slow enough for a second tap to land
      return jsonReply({ purchases: 12, checks: 3, foods: 7 })(route);
    },
  });
  const button = page.getByRole("button", { name: "Reset my account" });
  await expect(button).toBeDisabled();
  await page.getByLabel(/Type reset to confirm/).fill("rest");
  await expect(button).toBeDisabled();
  await page.getByLabel(/Type reset to confirm/).fill(" Reset ");
  await button.dblclick();
  await expect(page.getByRole("status").filter({ hasText: "Deleted" })).toContainText("purchases 12, pantry checks 3, foods 7");
  await expect(page.getByRole("status").filter({ hasText: "Deleted" })).toBeFocused(); // the button it came from is gone
  expect(sent).toEqual([{ confirm: " Reset ", email: ANA.email }]); // the account on screen: the server refuses if the browser changed hands
  expect(await marks(page)).toEqual([]); // else a food logged again today would stay hidden on the shopping list
  await page.getByRole("link", { name: "Go to Home" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "More" })).toBeVisible(); // still signed in: the app, not the sign-in screen
});

test("delete waits for the person's own email, then ends on a goodbye screen and forgets this device's list ticks", async ({ page }) => {
  const sent: unknown[] = [];
  await page.addInitScript(() => window.localStorage.setItem("forage-shop-2026-12-17", JSON.stringify({ ticked: ["Milk"], cleared: [] })));
  await openAccount(page, {
    "DELETE /api/account": (route) => { sent.push(route.request().postDataJSON()); return route.fulfill({ status: 204 }); },
  });
  const button = page.getByRole("button", { name: "Delete my account and data" });
  const email = page.getByLabel(/Type your email/);
  await email.fill("ben@example.invalid");
  await expect(button).toBeDisabled();
  await email.fill("  ANA@example.invalid ");
  await button.click();
  await expect(page.getByRole("heading", { level: 1, name: "Your account is deleted" })).toBeVisible();
  expect(sent).toEqual([{ confirm: "  ANA@example.invalid " }]);
  await expect(page.getByRole("navigation")).toHaveCount(0); // no app around it any more
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused(); // a screen reader hears that it is done
  expect(await marks(page)).toEqual([]);
  await expect(page.getByRole("link", { name: "Back to sign in" })).toHaveAttribute("href", "/");
});

test("a session that ended elsewhere sends the person to sign in, not to the goodbye screen", async ({ page }) => {
  await openAccount(page, { "DELETE /api/account": jsonReply({ detail: "sign_in" }, 401) });
  await page.getByLabel(/Type your email/).fill(ANA.email);
  await page.getByRole("button", { name: "Delete my account and data" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Know what to use before it goes off" })).toBeVisible();
});

test("a delete that fails says so on screen, and the person is still in the app", async ({ page }) => {
  await openAccount(page, { "DELETE /api/account": jsonReply({ detail: "server_error" }, 500) });
  await page.getByLabel(/Type your email/).fill(ANA.email);
  await page.getByRole("button", { name: "Delete my account and data" }).click();
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("did not go through");
  await expect.poll(() => seen(alert)).toBe(true);
  await expect(page.getByRole("heading", { level: 1, name: "Account" })).toBeVisible();
});

for (const [action, route, status, detail] of [["Reset my account", "POST /api/account/reset", 409, "other_account"],
                                              ["Delete my account and data", "DELETE /api/account", 400, "confirm_email"]] as const) {
  test(`${action} from a page left open for another account says why nothing was deleted`, async ({ page }) => {
    await openAccount(page, { [route]: jsonReply({ detail }, status) });
    const form = page.getByRole("region", { name: action });
    await form.getByRole("textbox").fill(action.startsWith("Reset") ? "reset" : ANA.email);
    await form.getByRole("button", { name: action }).click();
    await expect(form.getByRole("alert")).toContainText("signed in to another account, so nothing was deleted");
  });
}

/** Ana's delete whose reply is lost, then what /api/me answers when the app asks; a second delete finds no account. */
async function lostDelete(page: Page, me: Handler[]) {
  await page.addInitScript(() => window.localStorage.setItem("forage-shop-2026-12-17", JSON.stringify({ ticked: ["Milk"], cleared: [] })));
  let deletes = 0;
  const handlers: Record<string, Handler> = { "DELETE /api/account": (route) => (deletes++ === 0 ? down(route) : jsonReply({ detail: "sign_in" }, 401)(route)) };
  await openAccount(page, handlers);
  await page.route("**/api/me", (route) => (me.length > 1 ? me.shift()! : me[0])(route));
  await page.getByLabel(/Type your email/).fill(ANA.email);
  await page.getByRole("button", { name: "Delete my account and data" }).click();
}

test("a delete that went through but lost its reply still ends on the goodbye screen", async ({ page }) => {
  await lostDelete(page, [jsonReply({ detail: "sign_in" }, 401)]);
  await expect(page.getByRole("heading", { level: 1, name: "Your account is deleted" })).toBeVisible();
  expect(await marks(page)).toEqual([]);
});

test("a delete that never arrived says so and leaves the person in the app", async ({ page }) => {
  await lostDelete(page, [jsonReply(ANA)]);
  await expect(page.getByRole("alert")).toContainText("did not go through");
  expect(await marks(page)).toHaveLength(1);
});

test("a delete nobody can confirm yet does not claim either way, and trying again ends on the goodbye screen", async ({ page }) => {
  await lostDelete(page, [down]);
  await expect(page.getByRole("alert")).toContainText("may already be done");
  await page.getByRole("button", { name: "Delete my account and data" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your account is deleted" })).toBeVisible();
  expect(await marks(page)).toEqual([]);
});

test("a reset whose reply is lost says it may be done, and trying again says the kitchen is empty, not zeros", async ({ page }) => {
  let resets = 0;
  await openAccount(page, {
    "POST /api/account/reset": (route) => (resets++ === 0 ? down(route) : jsonReply({ purchases: 0, checks: 0, foods: 0 })(route)),
  });
  await page.getByLabel(/Type reset to confirm/).fill("reset");
  await page.getByRole("button", { name: "Reset my account" }).click();
  await expect(page.getByRole("alert")).toContainText("may already be done");
  await page.getByRole("button", { name: "Reset my account" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Your kitchen is empty" })).toBeVisible();
  await expect(page.getByText("purchases 0")).toHaveCount(0);
});

test("a long email fits at 320 px without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await openAccount(page, {}, { email: LONG_EMAIL, name: "Bartholomew" });
  await expect(page.getByText(LONG_EMAIL).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
