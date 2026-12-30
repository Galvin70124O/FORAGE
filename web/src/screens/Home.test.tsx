// @vitest-environment jsdom
// Home, the kitchen shelf: past its date first, then today, then the rest by days left; the month's waste; one request.
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import hi from "../i18n/hi.json";
import ta from "../i18n/ta.json";
import { setLang } from "../i18n";
import { ANA, html, json, mockApi, type Answer } from "../test/mockApi";
import { setMedia } from "../test/setup";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); setMedia(false); });

const food = (name: string, days: number | null, over = {}) => ({ food: name, category: "Vegetables", unit: "kg", expected: 0.5, expected_text: "500 g",
  available: 1, full_text: "1 kg", days_left: days, after_purchase: 1, last_check: "2026-12-20", ...over });
const shelfOf = (...foods: ReturnType<typeof food>[]) => ({ empty: false, foods });
const glance = (over = {}) => ({ spent: 340, wasted: 0, show_waste: true, list_shown: true, to_buy: 1, last_check: "2026-12-20", notes: [], ...over });
const figures = (over = {}) => ({ empty: false, check_due_days: null, use_first: [], glance: glance(), ...over });
const LIST = { empty: false, shown: true, reliable: true, weeks_to_go: null, items: [{ food: "Bread", amount: "1 loaf", category: "Bakery" }], enough: [] };
const NOTHING = { pantry: { empty: true, foods: [] }, figures: { empty: true, check_due_days: null, use_first: [], glance: null },
  shopping: { empty: true, shown: false, reliable: false, items: [], enough: [], weeks_to_go: null } };

/** Home's one request, answered in any way at all: slowly, with an error, with a page that is not the API's. */
function answer(home: Answer) {
  const api = mockApi({ "GET /api/me": json(ANA), "GET /api/home/all": home });
  render(<App />);
  return api;
}
const open = (pantry: unknown, parts: { figures?: unknown; shopping?: unknown } = {}) => answer(json({ pantry, figures: figures(), shopping: LIST, ...parts }));
const names = (list: HTMLElement) => [...list.querySelectorAll(".item__name")].map((item) => item.textContent);
/** How long the level bar in `part` is, or null when there is none. */
const level = (part: Element) => part.querySelector<HTMLElement>(".level > span")?.style.width ?? null;
const headings = () => screen.getAllByRole("heading").map((heading) => heading.textContent);

describe("what is past its date", () => {
  it("comes first, says to check it, and never says to use or eat it", async () => {
    open(shelfOf(food("Rice", 40), food("Spinach", 0), food("Paneer", -2)));
    const past = await screen.findByRole("region", { name: "Past its date. Check before using." });
    expect(headings().slice(0, 4)).toEqual(["Home", "Past its date. Check before using.", "Use today: Spinach", "On the shelf"]);
    expect(names(past)).toEqual(["Paneer"]);
    expect(past).not.toHaveTextContent(/use today|use first|eat/i);
    expect(within(past).getByRole("link", { name: /Paneer/ })).toHaveAttribute("href", "/pantry?food=Paneer");
  });
});

describe("what to use today", () => {
  it("is one large food, with how much is left and a way to say so", async () => {
    open(shelfOf(food("Milk", 3), food("Spinach", 0)));
    const today = await screen.findByRole("region", { name: "Use today: Spinach" });
    expect(today).toHaveTextContent("500 g left");
    expect(within(today).getByRole("link", { name: "Update what's left" })).toHaveAttribute("href", "/pantry?food=Spinach");
  });

  it("shows them all when several are due", async () => {
    open(shelfOf(food("Spinach", 0), food("Curd", 0), food("Milk", 1)));
    const today = await screen.findByRole("region", { name: "Use today: 2 foods" });
    expect(names(today)).toEqual(["Spinach", "Curd"]);
  });

  it("is only a heading on a calm day, and every food stays on the shelf", async () => {
    open(shelfOf(food("Rice", null), food("Milk", 3), food("Eggs", 9)));
    expect(await screen.findByRole("heading", { level: 2, name: "Nothing to use up today" })).toBeInTheDocument();
    expect(document.querySelector(".hero")).toBeNull();
    expect(names(screen.getByRole("list", { name: "On the shelf" }))).toEqual(["Milk", "Eggs"]);
  });

  it("shows how much is left as a bar, and none when that is not known", async () => {
    open(shelfOf(food("Spinach", 0)));
    expect(level(await screen.findByRole("region", { name: "Use today: Spinach" }))).toBe("50%");
    cleanup();
    open(shelfOf(food("Spinach", 0, { after_purchase: null })));
    expect(level(await screen.findByRole("region", { name: "Use today: Spinach" }))).toBeNull();
  });

  it("reads the same way round in Hindi and Tamil, with the name as it was typed", async () => {
    open(shelfOf(food("Spinach", 0)));
    await screen.findByRole("region", { name: "Use today: Spinach" });
    for (const [lang, words] of [["hi", hi], ["ta", ta]] as const) {
      await act(async () => { await setLang(lang); });
      expect(await screen.findByRole("heading", { name: words.today_food.replace("{food}", "Spinach") })).toBeInTheDocument();
      expect(words.today_food).toMatch(/: \{food\}$/);
    }
  });
});

describe("the shelf", () => {
  it("runs from soonest to go off to no date, and leaves out what is finished", async () => {
    open(shelfOf(food("Rice", null), food("Eggs", 9), food("Salt", null, { expected: 0 }), food("Milk", 1), food("Spinach", 0)));
    await screen.findByRole("list", { name: "On the shelf" });
    expect(names(document.body)).toEqual(["Milk", "Eggs", "Rice"]);
  });

  it("says once that foods have no date, and still says it of each one to a screen reader", async () => {
    open(shelfOf(food("Eggs", 9), food("Rice", null), food("Salt", null)));
    const undated = await screen.findByRole("list", { name: "No dates for these foods" });
    expect(screen.getAllByText("No dates for these foods")).toHaveLength(1);
    expect(screen.getByText("Soonest to go off first")).toBeInTheDocument();
    expect(names(undated)).toEqual(["Rice", "Salt"]);
    for (const said of within(undated).getAllByText("No date")) expect(said).toHaveClass("hidden");
    expect(within(undated).getAllByRole("link", { name: /No date/ })).toHaveLength(2);
  });

  it("does not promise an order when no food has a date", async () => {
    open(shelfOf(food("Rice", null), food("Salt", null)));
    expect(await screen.findByRole("list", { name: "No dates for these foods" })).toBeInTheDocument();
    expect(screen.queryByText("Soonest to go off first")).not.toBeInTheDocument();
  });

  it("says how soon in words, and that a food was never checked only when there is no date to give", async () => {
    open(shelfOf(food("Spinach", 0), food("Milk", 1), food("Eggs", 9, { last_check: null }), food("Rice", null), food("Salt", null, { last_check: null })));
    const shelf = await screen.findByRole("region", { name: "On the shelf" });
    const items = within(shelf).getAllByRole("listitem").map((item) => item.textContent);
    expect(items).toEqual(["Milk500 g1 day left", "Eggs500 g9 days left", "Rice500 gNo date", "Salt500 gNo dateNot checked yet"]);
  });

  it("draws a food whose level is not known in full colour, with its amount in words and no level bar", async () => {
    open(shelfOf(food("Spinach", 0), food("Milk", 2, { after_purchase: null }), food("Eggs", 3)));
    const [milk, eggs] = within(await screen.findByRole("list", { name: "On the shelf" })).getAllByRole("listitem");
    expect(milk.querySelector(".pic__used")).toBeNull();
    expect(milk).toHaveTextContent("500 g");
    expect(level(milk)).toBeNull();
    expect(eggs.querySelector(".pic__used")).not.toBeNull();
    expect(level(eggs)).toBe("50%");
  });

  const many = (n: number) => shelfOf(...Array.from({ length: n }, (_, i) => food(`Food ${i + 1}`, i - 1)));
  const count = () => new Set([...document.querySelectorAll(".item__name")].map((item) => item.textContent)).size;

  it("shows a phone the 9 most urgent foods, then all of them", async () => {
    open(many(24));
    const user = userEvent.setup();
    await screen.findByRole("region", { name: "Use today: Food 2" });
    expect(count()).toBe(8); // and the large one
    await user.click(screen.getByRole("button", { name: "Show all 24" }));
    expect(count()).toBe(23);
    expect(screen.queryByRole("button", { name: /Show all/ })).not.toBeInTheDocument();
  });

  it("holds 100 foods on a laptop behind the first 24", async () => {
    setMedia(true);
    open(many(100));
    await screen.findByRole("region", { name: "Use today: Food 2" });
    expect(count()).toBe(23);
    expect(screen.getByRole("button", { name: "Show all 100" })).toBeInTheDocument();
  });
});

describe("an empty shelf", () => {
  it("asks what you bought, and every common food on it is a way to start", async () => {
    open(NOTHING.pantry, NOTHING);
    expect(await screen.findByRole("heading", { name: "Your shelf is empty. What did you buy?" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Log a purchase" })).toHaveAttribute("href", "/bought");
    expect(screen.getByRole("link", { name: "Milk" })).toHaveAttribute("href", "/bought?food=Milk");
    expect(screen.queryByText(/₹/)).not.toBeInTheDocument();
    expect(level(document.body)).toBeNull(); // nothing is on it yet
  });

  it("says when everything has been used up", async () => {
    open(shelfOf(food("Milk", null, { expected: 0 })));
    expect(await screen.findByRole("heading", { name: "Nothing is left on the shelf." })).toBeInTheDocument();
  });
});

describe("the month's money", () => {
  const month = () => screen.findByRole("region", { name: "This month" });

  it("shows what was thrown away and what was spent as two plain figures, with Indian grouping", async () => {
    open(shelfOf(food("Milk", 0)), { figures: figures({ glance: glance({ wasted: 1450, spent: 126765 }) }) });
    expect(await month()).toHaveTextContent("About ₹1,450thrown away this month₹1,26,765spent this month");
  });

  it("says nothing was thrown away when that is known", async () => {
    open(shelfOf(food("Milk", 0)));
    expect(await month()).toHaveTextContent("₹0thrown away this month₹340spent this month");
  });

  it("never shows a zero it cannot stand behind: before the first check it says what to do", async () => {
    open(shelfOf(food("Milk", 0)), { figures: figures({ glance: glance({ show_waste: false, notes: [{ key: "no_check_yet", values: {} }] }) }) });
    expect(await month()).not.toHaveTextContent("₹0");
    expect(await month()).toHaveTextContent("₹340spent this month");
    expect(await month()).toHaveTextContent("Do your first pantry check");
    expect(screen.getByRole("link", { name: "Do a pantry check" })).toHaveAttribute("href", "/pantry");
  });

  it("names what may not be finished in time, but not a food already past its date", async () => {
    const risk = (name: string, days_left: number | null) => ({ food: name, quantity: 1, unit: "kg", amount: "1 kg", days_left, category: null, risk_value: 70 });
    open(shelfOf(food("Milk", 0)), { figures: figures({ use_first: [risk("Paneer", -1), risk("Curd", 4), risk("Atta", null), { ...risk("Milk", 0), risk_value: null }] }) });
    expect(await month()).toHaveTextContent("May not be finished in time: Curd, Atta");
  });

  it("reminds about a check that is due", async () => {
    open(shelfOf(food("Milk", 0)), { figures: figures({ check_due_days: 11 }) });
    expect(await screen.findByText(/It has been 11 days since your last pantry check/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Check now" })).toHaveAttribute("href", "/pantry");
  });
});

describe("the shopping list", () => {
  it("stands beside the shelf on a laptop, and is one line on a phone", async () => {
    open(shelfOf(food("Milk", 0)));
    expect(await screen.findByRole("link", { name: "1 thing to buy this week." })).toHaveAttribute("href", "/shopping");
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("counts your own items too, also before there is a worked-out list", async () => {
    const own = [{ food: "Salt", category: null }, { food: "Matches", category: null }];
    open(shelfOf(food("Milk", 0)), { shopping: { ...LIST, own } });
    expect(await screen.findByRole("link", { name: "3 things to buy this week." })).toBeInTheDocument();
    cleanup();
    open(shelfOf(food("Milk", 0)), { shopping: { ...LIST, shown: false, items: [], own } });
    expect(await screen.findByRole("link", { name: "2 things to buy this week." })).toBeInTheDocument();
  });

  it("can be ticked on a laptop", async () => {
    setMedia(true);
    open(shelfOf(food("Milk", 0)));
    const side = await screen.findByRole("complementary", { name: "Shopping list" });
    await userEvent.setup().click(await within(side).findByRole("checkbox", { name: /Bread/ }));
    expect(side).toHaveTextContent("1 of 1 in the basket");
  });
});

describe("the request and its states", () => {
  it("is an empty shelf while it loads, with bars where a laptop's list goes, and no bars once it has failed", async () => {
    setMedia(true);
    answer(() => new Promise<Response>(() => {}));
    const side = await screen.findByRole("complementary", { name: "Shopping list" });
    expect(document.querySelectorAll(".page .shelf .plank").length).toBeGreaterThan(3);
    expect(within(side).getByRole("status", { name: "Loading" })).toBeInTheDocument();
    cleanup();
    answer(json({ detail: "server_error" }, 500));
    expect(await screen.findByRole("alert")).toHaveTextContent("This did not load");
    expect(screen.queryByRole("status", { name: "Loading" })).not.toBeInTheDocument();
  });

  it("asks once for everything, for the phone's own day and language", async () => {
    const { seen } = open(shelfOf(food("Spinach", 0)));
    await screen.findByRole("region", { name: "Use today: Spinach" });
    const asked = seen.map((call) => call.path.replace(/\d{4}-\d{2}-\d{2}/, "DAY")).filter((path) => path.includes("DAY"));
    expect(asked).toEqual(["/api/home/all?today=DAY&lang=en"]);
  });

  it("says one thing when it does not load, and Retry brings all of it", async () => {
    let broken = true;
    answer(() => (broken ? json({ detail: "server_error" }, 500) : json({ pantry: shelfOf(food("Spinach", 0)), figures: figures(), shopping: LIST })));
    expect(await screen.findAllByText("Something went wrong on our side.")).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: "Home" })).toBeInTheDocument();
    broken = false;
    await userEvent.setup().click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("region", { name: "Use today: Spinach" })).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "1 thing to buy this week." })).toBeInTheDocument();
  });

  it("shows 'Waking up' once, inside the page, when the API answers with an HTML page", async () => {
    vi.useFakeTimers();
    setMedia(true); // a laptop has a second side that waits too
    answer(() => html());
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    await act(async () => { await vi.advanceTimersByTimeAsync(3500); });
    expect(screen.getByRole("heading", { level: 1, name: "Home" })).toBeInTheDocument();
    expect(screen.getAllByText("Waking up the kitchen…")).toHaveLength(1);
  });
});
