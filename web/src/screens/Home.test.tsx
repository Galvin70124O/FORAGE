// @vitest-environment jsdom
// BUILD_PLAN 2.5: Home: what to use first, what may go to waste, the month at a glance, the first-run state.
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import ta from "../i18n/ta.json";
import { setLang } from "../i18n";
import { ANA, json, mockApi } from "../test/mockApi";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const card = (over = {}) => ({ food: "Spinach", quantity: 0.5, unit: "kg", amount: "500 g", days_left: 1, category: "Vegetables", risk_value: null, ...over });
const glance = (over = {}) => ({ spent: 340, wasted: 0, show_waste: false, list_shown: false, to_buy: null, last_check: null, notes: [], ...over });
const figures = (over = {}) => ({ empty: false, check_due_days: null, use_first: [card()], glance: glance(), ...over });

function homeWith(body: unknown) {
  return mockApi({ "GET /api/me": json(ANA), "GET /api/home": json(body) });
}

describe("first run", () => {
  it("shows what to do first, with one action, when nothing is logged yet", async () => {
    homeWith({ empty: true, check_due_days: null, use_first: [], glance: null });
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Start by logging what you buy" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Log a purchase" })).toHaveAttribute("href", "/bought");
    expect(screen.queryByText("At a glance")).not.toBeInTheDocument();
  });
});

describe("use first", () => {
  it("lists each food with its amount, category and how soon it needs using", async () => {
    homeWith(figures({ use_first: [card({ food: "Spinach", days_left: 0 }), card({ food: "Milk", amount: "1 litre", days_left: 3, category: "Dairy" }),
      card({ food: "Rice", amount: "5 kg", days_left: null, category: "Grains" })] }));
    render(<App />);
    const list = await screen.findByRole("list", { name: "Use first" });
    const [spinach, milk, rice] = within(list).getAllByRole("listitem");
    expect(spinach).toHaveTextContent("Spinach");
    expect(spinach).toHaveTextContent("500 g");
    expect(spinach).toHaveTextContent("Vegetables");
    expect(spinach).toHaveTextContent("Use today");
    expect(milk).toHaveTextContent("3 days left");
    expect(rice).toHaveTextContent("No date");
  });

  it("says what may go to waste, in rupees, and when it is not worked out", async () => {
    homeWith(figures({ use_first: [card({ food: "Paneer", risk_value: 70, days_left: 4 }), card({ food: "Curd", risk_value: 0, days_left: 5 }),
      card({ food: "Rice", risk_value: null, days_left: 9 })] }));
    render(<App />);
    const [paneer, curd, rice] = within(await screen.findByRole("list", { name: "Use first" })).getAllByRole("listitem");
    expect(paneer).toHaveTextContent("About ₹70 may go to waste.");
    expect(curd).toHaveTextContent("May not be finished in time.");
    expect(rice).not.toHaveTextContent(/waste|finished/);
  });

  it("shows five and the rest behind 'Show all', soonest first", async () => {
    const many = Array.from({ length: 7 }, (_, i) => card({ food: `Food ${i + 1}`, days_left: i }));
    homeWith(figures({ use_first: many }));
    const user = userEvent.setup();
    render(<App />);
    const list = await screen.findByRole("list", { name: "Use first" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(5);
    await user.click(screen.getByRole("button", { name: "Show all (7)" }));
    expect(within(screen.getByRole("list", { name: "Use first" })).getAllByRole("listitem")).toHaveLength(7);
    expect(screen.queryByRole("button", { name: /Show all/ })).not.toBeInTheDocument();
  });

  it("says so when nothing needs using", async () => {
    homeWith(figures({ use_first: [] }));
    render(<App />);
    expect(await screen.findByText("Nothing needs using up in the next 3 days.")).toBeInTheDocument();
  });
});

describe("the pantry check reminder", () => {
  it("shows how long it has been, with a link to the check", async () => {
    homeWith(figures({ check_due_days: 11 }));
    render(<App />);
    expect(await screen.findByText(/It has been 11 days since your last pantry check/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Check now" })).toHaveAttribute("href", "/pantry");
  });
  it("is not there when no check is due", async () => {
    homeWith(figures());
    render(<App />);
    await screen.findByRole("list", { name: "Use first" });
    expect(screen.queryByRole("link", { name: "Check now" })).not.toBeInTheDocument();
  });
});

describe("at a glance", () => {
  const tile = (label: string) => screen.getByText(label).closest("li") as HTMLElement;

  it("shows the month's figures with Indian grouping and the last check as a day", async () => {
    homeWith(figures({ glance: glance({ spent: 126765, wasted: 450, show_waste: true, list_shown: true, to_buy: 6, last_check: "2026-12-15" }) }));
    render(<App />);
    await screen.findByRole("heading", { name: "At a glance" });
    expect(tile("spent this month")).toHaveTextContent("₹1,26,765");
    expect(tile("thrown away this month")).toHaveTextContent("₹450");
    expect(tile("to buy this week")).toHaveTextContent("6");
    expect(tile("last pantry check")).toHaveTextContent("15 Dec");
    expect(screen.getByRole("link", { name: "Open the shopping list" })).toHaveAttribute("href", "/shopping");
  });

  it("shows a dash, never a misleading zero, for what cannot be worked out yet", async () => {
    homeWith(figures({ glance: glance({ notes: [{ key: "no_check_yet", values: {} }] }) }));
    render(<App />);
    await screen.findByRole("heading", { name: "At a glance" });
    expect(tile("thrown away this month")).toHaveTextContent("—");
    expect(tile("to buy this week")).toHaveTextContent("—");
    expect(tile("last pantry check")).toHaveTextContent("—");
    expect(screen.getByText(/Do your first pantry check/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Do a pantry check" })).toHaveAttribute("href", "/pantry");
  });

  it("prints zero waste as a value, and words the notes (with the plural s)", async () => {
    homeWith(figures({ glance: glance({ wasted: 0, show_waste: true, list_shown: true, to_buy: 0,
      notes: [{ key: "smarter_after", values: { weeks: 1 } }] }) }));
    render(<App />);
    await screen.findByRole("heading", { name: "At a glance" });
    expect(tile("thrown away this month")).toHaveTextContent("₹0");
    expect(screen.getByText(/more week\./)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open the shopping list" })).not.toBeInTheDocument();
  });
});

describe("requests and states", () => {
  it("asks for the phone's own day and the language in use", async () => {
    const { seen } = homeWith(figures());
    render(<App />);
    await screen.findByRole("list", { name: "Use first" });
    expect(seen.find((call) => call.path.startsWith("/api/home"))?.path).toMatch(/^\/api\/home\?today=\d{4}-\d{2}-\d{2}&lang=en$/);
  });

  it("asks again in Tamil when the language changes, and shows the words in Tamil", async () => {
    const { seen } = homeWith(figures());
    render(<App />);
    await screen.findByRole("list", { name: "Use first" });
    await act(async () => { await setLang("ta"); });
    expect(await screen.findByRole("heading", { name: ta.use_first })).toBeInTheDocument();
    expect(seen.some((call) => call.path.endsWith("&lang=ta"))).toBe(true);
  });

  it("keeps its title and shows 'Waking up' inside the page when the API answers with an HTML page", async () => {
    vi.useFakeTimers();
    mockApi({ "GET /api/me": json(ANA), "GET /api/home": () => new Response("<html>waking</html>", { status: 200, headers: { "content-type": "text/html" } }) });
    render(<App />);
    await act(async () => { await vi.advanceTimersByTimeAsync(10); }); // signed in; Home starts waiting for its own figures
    await act(async () => { await vi.advanceTimersByTimeAsync(3500); });
    expect(screen.getByRole("heading", { level: 1, name: "Home" })).toBeInTheDocument();
    expect(screen.getByText("Waking up the kitchen…")).toBeInTheDocument();
  });

  it("shows an error with Retry, inside the page, when the request fails for good", async () => {
    mockApi({ "GET /api/me": json(ANA), "GET /api/home": json({ detail: "server_error" }, 500) });
    render(<App />);
    expect(await screen.findByText("Something went wrong on our side.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Home" })).toBeInTheDocument();
  });
});
