// @vitest-environment jsdom
// BUILD_PLAN 2.6: "I bought": tap a food, choose how much, save; repeat the last purchase or last week.
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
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
