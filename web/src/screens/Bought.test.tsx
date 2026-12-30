// @vitest-environment jsdom
// BUILD_PLAN 2.6: "I bought": tap a food, choose how much, save; repeat the last purchase or last week.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { setLang } from "../i18n";
import ta from "../i18n/ta.json";
import { ANA, json, mockApi } from "../test/mockApi";
import { setMedia } from "../test/setup";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); setMedia(false); });

const SCREEN = {
  tiles: ["Milk", "Paneer", "Bread"], names: ["Quinoa"], repeat_last: { food: "Paneer", amount: "250 g" },
  repeat_week: [{ food: "Milk", amount: "1 litre" }, { food: "Paneer", amount: "250 g" }],
  recent: [{ id: 3, date: "2026-12-12", food: "Paneer", amount: "250 g", price: 80 }],
};
const MILK = {
  food: "Milk", known: true, unit: "L", category: "Dairy", shelf_life_days: 4, last_price: 60, default_value: 1,
  presets: [{ label: "½ litre", value: 0.5 }, { label: "1 litre", value: 1 }, { label: "2 litres", value: 2 }],
};
const QUINOA = { ...MILK, food: "Quinoa", known: false, unit: "kg", category: "Other", shelf_life_days: 7, last_price: null, default_value: null,
  presets: [{ label: "250 g", value: 0.25 }, { label: "½ kg", value: 0.5 }, { label: "1 kg", value: 1 }] };
const LIST = { empty: false, shown: true, reliable: true, weeks_to_go: null, enough: [],
  items: [{ food: "Milk", amount: "2 litres", category: "Dairy" }, { food: "Bread", amount: "1 loaf", category: "Bakery" }] };

function open(extra:Record<string, Response | (() => Response)> = {}, food: Record<string, unknown> = MILK) {
  window.history.replaceState({}, "", "/bought");
  return mockApi({
    "GET /api/me": json(ANA), "GET /api/bought": json(SCREEN), "GET /api/bought/food": json(food),
    "POST /api/purchases": json({ id: 9 }, 201), "POST /api/bought/repeat": json({ added: 1 }), ...extra,
  });
}
const posts = (api: ReturnType<typeof open>, path: string) => api.seen.filter((call) => call.method === "POST" && call.path === path);

describe("choosing a food", () => {
  it("shows the usual foods, the repeat choices and what was bought recently", async () => {
    open();
    render(<App />);
    const tiles = await screen.findByRole("list", { name: "Your usual foods" });
    expect(within(tiles).getAllByRole("button").map((button) => button.textContent)).toEqual(["Milk", "Paneer", "Bread"]);
    expect(screen.getByRole("button", { name: "Repeat last purchase (Paneer, 250 g)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Repeat last week (2 items)" })).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Recently bought" })).getByText(/Paneer/)).toBeInTheDocument();
  });

  it("calls the starter foods 'Common foods' and offers no repeat when nothing was bought yet", async () => {
    open({ "GET /api/bought": json({ tiles: ["Milk"], names: [], repeat_last: null, repeat_week: [], recent: [] }) });
    render(<App />);
    expect(await screen.findByRole("list", { name: "Common foods" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Repeat/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Recently bought" })).not.toBeInTheDocument();
  });

  it("offers to scan a bill before anything else", async () => {
    open();
    render(<App />);
    const scan = await screen.findByRole("button", { name: /^Scan a bill/ });
    const milk = screen.getByRole("button", { name: "Milk" });
    expect(scan.compareDocumentPosition(milk) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await userEvent.setup().click(scan);
    expect(await screen.findByRole("heading", { name: "Add from a shopping bill" })).toBeInTheDocument();
  });

  it("draws every tile, and a food typed by hand gets the drawing of its own type", async () => {
    const tiles = ["Milk", "Grandma's special", "Mystery"];
    open({ "GET /api/bought": json({ ...SCREEN, tiles, categories: { Milk: "Dairy", "Grandma's special": "Spices", Mystery: null } }) });
    render(<App />);
    await screen.findByRole("button", { name: "Milk" });
    const drawings = tiles.map((name) => screen.getByRole("button", { name }).querySelector("svg")?.innerHTML);
    expect(new Set(drawings).size).toBe(3);
    expect(drawings.every(Boolean)).toBe(true);
  });

  it("opens the food an empty shelf on Home was tapped on", async () => {
    open();
    window.history.replaceState({}, "", "/bought?food=Milk");
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Milk" })).toBeInTheDocument();
  });

  it("keeps the foods in view on a laptop while the amount is chosen beside them", async () => {
    setMedia(true);
    open();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Milk" }));
    const beside = screen.getByRole("complementary", { name: "How much?" });
    expect(await within(beside).findByRole("heading", { name: "Milk" })).toHaveFocus();
    expect(screen.getByRole("button", { name: "Milk" })).toHaveAttribute("aria-current", "true");
  });

  it("shows the shopping list beside the foods on a laptop until one is picked, and again, up to date, after a save", async () => {
    setMedia(true);
    let list = LIST;
    const api = open({ "GET /api/shopping": () => json(list) });
    const user = userEvent.setup();
    render(<App />);
    const beside = await screen.findByRole("complementary", { name: "Shopping list" });
    expect(await within(beside).findByRole("checkbox", { name: /Milk/ })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Milk" }));
    expect(await within(beside).findByRole("button", { name: "Save" })).toBeInTheDocument();
    expect(within(beside).queryByRole("checkbox")).not.toBeInTheDocument();
    list = { ...LIST, items: LIST.items.slice(1) }; // the milk just bought is no longer needed
    await user.click(within(beside).getByRole("button", { name: "Save" }));
    expect(await within(beside).findByText("Saved: Milk, 1 litre, ₹60.")).toHaveFocus();
    await waitFor(() => expect(within(beside).queryByRole("checkbox", { name: /Milk/ })).not.toBeInTheDocument());
    expect(within(beside).getByRole("checkbox", { name: /Bread/ })).toBeInTheDocument();
    expect(posts(api, "/api/purchases")).toHaveLength(1);
  });

  it("shows your own items beside the foods before there is a worked-out list", async () => {
    setMedia(true);
    open({ "GET /api/shopping": json({ ...LIST, shown: false, items: [], own: [{ food: "Salt", category: null }] }) });
    render(<App />);
    expect(await screen.findByRole("checkbox", { name: "Salt" })).toBeInTheDocument();
  });

  it("says what to do beside the foods when there is no list to show, and a phone never asks for one", async () => {
    setMedia(true);
    open({ "GET /api/shopping": json({ detail: "server_error" }, 500) });
    const { unmount } = render(<App />);
    expect(await screen.findByText("Tap a food to say how much you bought.")).toBeInTheDocument();
    unmount();
    setMedia(false);
    const phone = open({ "GET /api/shopping": json(LIST) });
    render(<App />);
    await screen.findByRole("button", { name: "Milk" });
    expect(phone.seen.some((call) => call.path.startsWith("/api/shopping"))).toBe(false);
  });

  it("keeps a half-filled form when a tablet is turned, both ways", async () => {
    setMedia(true);
    open();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Milk" }));
    await user.click(await screen.findByRole("button", { name: "2 litres" }));
    const price = () => screen.getByLabelText(/Price paid/);
    await user.clear(price());
    await user.type(price(), "118");
    for (const wide of [false, true]) {
      act(() => setMedia(wide));
      expect(screen.getByRole("heading", { level: 1, name: "I bought" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "2 litres" })).toHaveAttribute("aria-pressed", "true");
      expect(price()).toHaveValue(118);
      expect(price()).toHaveFocus();
      expect(screen.queryByRole("list", { name: "Your usual foods" }) !== null).toBe(wide); // a phone shows the form alone
    }
  });

  it("opens the amounts for the tapped food with last time's amount chosen", async () => {
    open();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Milk" }));
    expect(await screen.findByRole("heading", { name: "Milk" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "1 litre" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "2 litres" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByLabelText(/Price paid/)).toHaveValue(60);
  });

  it("takes a food typed in the search box, known or new", async () => {
    const api = open();
    const user = userEvent.setup();
    render(<App />);
    await user.type(await screen.findByLabelText(/Another food/), "  quinoa ");
    await user.click(screen.getByRole("button", { name: "Use this food" }));
    await screen.findByRole("heading", { name: "Milk" }); // the mocked answer; the request is what matters
    expect(api.seen.some((call) => call.path.startsWith("/api/bought/food?name=quinoa"))).toBe(true);
  });
});

describe("saving", () => {
  it("saves the chosen amount and price for today and says what was saved", async () => {
    const api = open();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Milk" }));
    await user.click(await screen.findByRole("button", { name: "2 litres" }));
    await user.clear(screen.getByLabelText(/Price paid/));
    await user.type(screen.getByLabelText(/Price paid/), "120");
    await user.click(screen.getByRole("button", { name: "Save" }));
    const said = await screen.findByText("Saved: Milk, 2 litres, ₹120.");
    expect(said).toHaveAttribute("role", "status");
    expect(said).toHaveFocus(); // the form that had it is gone
    const [sent] = posts(api, "/api/purchases");
    expect(sent.body).toMatchObject({ food: "Milk", quantity: 2, unit: "L", total_price: 120 });
    expect(sent.body).not.toHaveProperty("category"); // a known food keeps its own
    expect((sent.body as { date: string }).date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(screen.queryByRole("heading", { name: "Milk" })).not.toBeInTheDocument(); // back to choosing a food
  });

  it("lets another amount and unit replace the everyday choices", async () => {
    const api = open();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Milk" }));
    await user.click(await screen.findByText("Other amount"));
    await user.type(screen.getByLabelText("Amount"), "750");
    await user.selectOptions(screen.getByLabelText("Unit"), "ml");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(posts(api, "/api/purchases")).toHaveLength(1));
    expect(posts(api, "/api/purchases")[0].body).toMatchObject({ quantity: 750, unit: "ml" });
  });

  it("names the units in the person's language and still saves the code", async () => {
    const api = open();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Milk" }));
    await user.click(await screen.findByText("Other amount"));
    await act(async () => { await setLang("ta"); });
    const unit = await screen.findByLabelText(ta.unit);
    expect(within(unit).getByRole("option", { name: "கட்டு" })).toHaveValue("bunch");
    expect(within(unit).getByRole("option", { name: "kg" })).toHaveValue("kg");
    await user.type(screen.getByLabelText(ta.amount), "3");
    await user.selectOptions(unit, "bunch");
    await user.click(screen.getByRole("button", { name: ta.save }));
    expect(await screen.findByText(/3 கட்டு/)).toBeInTheDocument();
    expect(posts(api, "/api/purchases")[0].body).toMatchObject({ quantity: 3, unit: "bunch" });
  });

  it("asks a new food for its type and how long it stays good, and sends both", async () => {
    const api = open({ "GET /api/bought/food": json(QUINOA) }, QUINOA);
    const user = userEvent.setup();
    render(<App />);
    await user.type(await screen.findByLabelText(/Another food/), "Quinoa");
    await user.click(screen.getByRole("button", { name: "Use this food" }));
    await user.selectOptions(await screen.findByLabelText("Type of food"), "Grains");
    await user.clear(screen.getByLabelText("Days it stays good"));
    await user.type(screen.getByLabelText("Days it stays good"), "180");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(posts(api, "/api/purchases")).toHaveLength(1));
    expect(posts(api, "/api/purchases")[0].body).toMatchObject({ food: "Quinoa", category: "Grains", shelf_life_days: 180, quantity: 0.5, unit: "kg" });
  });

  it("refuses an amount of 0 without sending anything", async () => {
    const api = open();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Milk" }));
    await user.click(await screen.findByText("Other amount"));
    await user.type(screen.getByLabelText("Amount"), "0");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The amount must be more than 0.");
    expect(posts(api, "/api/purchases")).toHaveLength(0);
  });

  it("saves once when Save is tapped twice quickly", async () => {
    let release: (value: Response) => void = () => {};
    const slow = () => new Promise<Response>((resolve) => { release = resolve; }) as unknown as Response;
    const api = open({ "POST /api/purchases": slow });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Milk" }));
    const save = await screen.findByRole("button", { name: "Save" });
    await user.dblClick(save);
    expect(posts(api, "/api/purchases")).toHaveLength(1);
    release(json({ id: 9 }, 201));
    await screen.findByText(/Saved: Milk/);
  });

  it("says so when the date is refused, and keeps the form so nothing is lost", async () => {
    open({ "POST /api/purchases": json({ detail: "future_date" }, 422) });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Milk" }));
    await user.click(await screen.findByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That day has not come yet.");
    expect(screen.getByRole("heading", { name: "Milk" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });
});

describe("one form saves one purchase", () => {
  const keys = (api: ReturnType<typeof open>) => posts(api, "/api/purchases").map((sent) => (sent.body as { key?: string }).key);
  const lose = () => json({ detail: "database_unavailable" }, 503); // no clear answer: it may have been saved

  it("sends the same key again after a lost reply, even with the amount corrected, and a new one for the next purchase", async () => {
    let answers = [lose, () => json({ id: 9 }, 201), () => json({ id: 10 }, 201)];
    const api = open({ "POST /api/purchases": () => { const [now, ...rest] = answers; answers = rest; return now(); } });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Milk" }));
    await user.click(await screen.findByRole("button", { name: "Save" }));
    await screen.findByRole("alert");
    await user.click(screen.getByRole("button", { name: "2 litres" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText(/Saved: Milk, 2 litres/);
    await user.click(await screen.findByRole("button", { name: "Milk" }));
    await user.click(await screen.findByRole("button", { name: "Save" }));
    await screen.findByText(/Saved: Milk, 1 litre/);
    const [first, again, next] = keys(api);
    expect(first).toMatch(/^[\w-]{1,36}$/);
    expect(again).toBe(first);
    expect(next).not.toBe(first);
  });

  it("keeps the key when the language is changed between the two tries", async () => {
    const api = open({ "POST /api/purchases": lose });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Milk" }));
    await user.click(await screen.findByRole("button", { name: "Save" }));
    await screen.findByRole("alert");
    await act(async () => { await setLang("ta"); });
    await user.click(await screen.findByRole("button", { name: ta.save }));
    await waitFor(() => expect(keys(api)).toHaveLength(2));
    expect(keys(api)[0]).toBeTruthy();
    expect(keys(api)[1]).toBe(keys(api)[0]);
  });

  it("uses another key for another food", async () => {
    const api = open({ "POST /api/purchases": lose });
    const user = userEvent.setup();
    render(<App />);
    for (const food of ["Milk", "Bread"]) {
      await user.click(await screen.findByRole("button", { name: food }));
      await user.click(await screen.findByRole("button", { name: "Save" }));
      await screen.findByRole("alert");
      await user.click(screen.getByRole("button", { name: "Change food" }));
    }
    expect(new Set(keys(api)).size).toBe(2);
  });
});

/** Only the date is fixed: timers run as usual, so user-event and findBy still work. */
const onDay = (day: string) => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(`${day}T10:00:00`)); };

describe("the day of one purchase", () => {
  beforeEach(() => onDay("2026-12-15"));

  it.each([["2026-12-16", "That day has not come yet."], ["1999-12-31", "Choose a date from the year 2000 or later."],
           ["", "Choose the day you shopped."]])("refuses %s before anything is sent", async (day, words) => {
    const api = open();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Milk" }));
    const field = await screen.findByLabelText("Date");
    expect(field).toHaveAttribute("max", "2026-12-15");
    expect(field).toHaveAttribute("min", "2000-01-01");
    fireEvent.change(field, { target: { value: day } });
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(words);
    expect(posts(api, "/api/purchases")).toHaveLength(0);
  });
});

describe("the bill's date", () => {
  beforeEach(() => onDay("2026-12-15"));
  const ROWS = { skipped: [], rows: [{ food: "Milk", quantity: 2, unit: "L", total_price: 120, category: "Dairy" },
                                     { food: "Bread", quantity: 1, unit: "unit", total_price: 45, category: "Bakery" }] };
  const field = () => screen.getByLabelText("Date on the bill");
  const type = (day: string) => fireEvent.change(field(), { target: { value: day } });
  const dates = (api: ReturnType<typeof open>) => posts(api, "/api/purchases").map((sent) => (sent.body as { date: string }).date);

  /** Paste a bill and read it. Each reading gives the next answer; the last one stays. */
  async function read(answers: object[], extra: Parameters<typeof open>[0] = {}) {
    let left = answers;
    const api = open({ "POST /api/bills/parse": () => { const [now, ...rest] = left; if (rest.length) left = rest; return json(now); }, ...extra });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: /^Scan a bill/ }));
    await user.click(screen.getByRole("button", { name: "Paste text" }));
    await user.type(screen.getByLabelText(/Paste a shopping bill/), "Milk 2 L 120");
    await user.click(screen.getByRole("button", { name: "Read the text" }));
    await screen.findByRole("heading", { name: "Check each row, then save" });
    const again = async () => {
      await user.click(screen.getByRole("button", { name: "Read the text" }));
      await waitFor(() => expect(screen.getByRole("button", { name: "Read the text" })).toBeEnabled());
    };
    return { api, user, again, save: () => user.click(screen.getByRole("button", { name: /^Save \d/ })) };
  }

  it("is filled from the bill, says so, and dates every row", async () => {
    const { api, save } = await read([{ ...ROWS, date: "2026-12-12" }]);
    expect(field()).toHaveValue("2026-12-12");
    expect(field()).toHaveAttribute("max", "2026-12-15");
    expect(field()).toHaveAccessibleDescription("Read from the bill. Check it before you save.");
    await save();
    await screen.findByText("Saved 2 purchases.");
    expect(dates(api)).toEqual(["2026-12-12", "2026-12-12"]);
  });

  it.each([["null", { ...ROWS, date: null }], ["left out by an older API", ROWS], ["after today on this phone", { ...ROWS, date: "2026-12-16" }]])(
    "is today, and says so, when the bill's own is %s", async (_, answer) => {
      const { api, save } = await read([answer]);
      expect(field()).toHaveValue("2026-12-15");
      expect(field()).toHaveAccessibleDescription(/^No clear date was found on the bill/);
      await save();
      await screen.findByText("Saved 2 purchases.");
      expect(dates(api)).toEqual(["2026-12-15", "2026-12-15"]);
    });

  it("can be changed, and then no longer claims to be the bill's or today's", async () => {
    const { api, save } = await read([{ ...ROWS, date: "2026-12-12" }]);
    type("2026-12-10");
    expect(field()).not.toHaveAccessibleDescription();
    await save();
    await screen.findByText("Saved 2 purchases.");
    expect(dates(api)).toEqual(["2026-12-10", "2026-12-10"]);
  });

  it.each([["2026-12-16", "That day has not come yet."], ["1999-12-31", "Choose a date from the year 2000 or later."],
           ["", "Choose the day you shopped."]])("refuses %s, sends nothing and goes to the date", async (day, words) => {
    const { api, save } = await read([{ ...ROWS, date: "2026-12-12" }]);
    type(day);
    await save();
    expect(await screen.findByRole("alert")).toHaveTextContent(words);
    expect(field()).toHaveFocus();
    expect(field()).toBeInvalid();
    expect(posts(api, "/api/purchases")).toHaveLength(0);
    type("2026-12-11");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("needs a tick when it is more than 60 days ago, and a change clears the tick", async () => {
    const { api, user, save } = await read([{ ...ROWS, date: "2026-10-16" }]);
    expect(screen.queryByRole("checkbox", { name: "Yes, that date is right" })).not.toBeInTheDocument(); // 60 days: still fine
    type("2026-10-15");
    expect(screen.getByText("15 Oct is 61 days ago.")).toBeInTheDocument();
    await save();
    expect(await screen.findByRole("alert")).toHaveTextContent("Confirm the old date or change it, then save.");
    const tick = () => screen.getByRole("checkbox", { name: "Yes, that date is right" });
    expect(tick()).toHaveFocus();
    expect(posts(api, "/api/purchases")).toHaveLength(0);
    await user.click(tick());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    type("2026-10-14");
    expect(tick()).not.toBeChecked();
    await user.click(tick());
    await save();
    await screen.findByText("Saved 2 purchases.");
    expect(dates(api)).toEqual(["2026-10-14", "2026-10-14"]);
  });

  it("asks for no tick on a date that is refused anyway", async () => {
    await read([{ ...ROWS, date: "2026-12-12" }]);
    type("0002-12-12"); // half way through typing a year
    expect(screen.queryByRole("checkbox", { name: "Yes, that date is right" })).not.toBeInTheDocument();
  });

  it("survives a new reading without a date, whether typed or read", async () => {
    const { again } = await read([{ ...ROWS, date: "2026-12-12" }, { ...ROWS, rows: ROWS.rows.slice(1), date: null }]);
    await again();
    await waitFor(() => expect(screen.queryByRole("group", { name: "Row 2" })).not.toBeInTheDocument());
    expect(field()).toHaveValue("2026-12-12");
    expect(field()).toHaveAccessibleDescription("Read from the bill. Check it before you save.");
    type("2026-12-10");
    await again();
    expect(field()).toHaveValue("2026-12-10");
  });

  it("keeps a corrected date when the same wrong one is read again, and takes a different one", async () => {
    const { again } = await read([{ ...ROWS, date: "2026-12-02" }, { ...ROWS, date: "2026-12-02" }, { ...ROWS, date: "2026-12-13" }]);
    type("2026-12-12");
    await again();
    expect(field()).toHaveValue("2026-12-12");
    await again(); // the same rows with another date
    expect(field()).toHaveValue("2026-12-13");
  });

  it("locks once a row is saved, and the rows still missing get the same date even after midnight", async () => {
    let sent = 0;
    const { api, user, save } = await read([{ ...ROWS, date: "2026-10-15" }],
      { "POST /api/purchases": () => (++sent === 2 ? json({ detail: "server_error" }, 500) : json({ id: sent }, 201)) });
    await user.click(screen.getByRole("checkbox", { name: "Yes, that date is right" }));
    await save();
    expect(await screen.findByRole("alert")).toHaveTextContent("Saved 1 of 2");
    expect(field()).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Yes, that date is right" })).toBeDisabled();
    await save();
    await screen.findByText("Saved 2 purchases.");
    expect(dates(api)).toEqual(["2026-10-15", "2026-10-15", "2026-10-15"]);
  });

  it("a date 60 days ago that turns 61 after midnight does not block the rest of a half-saved bill", async () => {
    let sent = 0;
    const { api, save } = await read([{ ...ROWS, date: "2026-10-16" }],
      { "POST /api/purchases": () => (++sent === 2 ? json({ detail: "server_error" }, 500) : json({ id: sent }, 201)) });
    await save();
    await screen.findByRole("alert");
    vi.setSystemTime(new Date("2026-12-16T00:05:00"));
    await save();
    await screen.findByText("Saved 2 purchases.");
    expect(dates(api)).toEqual(["2026-10-16", "2026-10-16", "2026-10-16"]);
  });

  it("stays open to change after a save that certainly saved nothing", async () => {
    const { save } = await read([{ ...ROWS, date: "2026-12-12" }], { "POST /api/purchases": json({ detail: "server_error" }, 500) });
    await save();
    await screen.findByRole("alert");
    expect(field()).toBeEnabled();
  });
});

describe("repeating", () => {
  it("repeats the last purchase in one tap", async () => {
    const api = open();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: /Repeat last purchase/ }));
    expect(await screen.findByText("Saved: Paneer, 250 g.")).toBeInTheDocument();
    expect(posts(api, "/api/bought/repeat")[0].body).toMatchObject({ which: "last" });
  });

  it("lists last week's items and adds them only when asked", async () => {
    const api = open({ "POST /api/bought/repeat": json({ added: 2 }) });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Repeat last week (2 items)" }));
    const ask = screen.getByRole("group", { name: "Repeat last week's shopping" });
    expect(ask).toHaveTextContent("Add these 2 items again, dated today?");
    expect(ask).toHaveTextContent("Milk: 1 litre");
    expect(posts(api, "/api/bought/repeat")).toHaveLength(0);
    await user.click(within(ask).getByRole("button", { name: "Add them" }));
    expect(await screen.findByText("Saved 2 purchases.")).toBeInTheDocument();
    expect(posts(api, "/api/bought/repeat")[0].body).toMatchObject({ which: "week" });
  });

  it("adds nothing when last week's list is cancelled", async () => {
    const api = open();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Repeat last week (2 items)" }));
    await user.click(within(screen.getByRole("group", { name: "Repeat last week's shopping" })).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("group", { name: "Repeat last week's shopping" })).not.toBeInTheDocument();
    expect(posts(api, "/api/bought/repeat")).toHaveLength(0);
  });
});
