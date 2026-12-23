// @vitest-environment jsdom
// BUILD_PLAN 2.6: "I bought": tap a food, choose how much, save; repeat the last purchase or last week.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../App";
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

function open(extra: Record<string, Response | (() => Response)> = {}, food: Record<string, unknown> = MILK) {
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
    expect(await screen.findByText("Tap a food to say how much you bought.")).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Milk" }));
    const beside = screen.getByRole("complementary");
    expect(await within(beside).findByRole("heading", { name: "Milk" })).toHaveFocus();
    expect(screen.getByRole("button", { name: "Milk" })).toHaveAttribute("aria-current", "true");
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
