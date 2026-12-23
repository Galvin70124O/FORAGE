// @vitest-environment jsdom
// The pantry check: shelves by type, one food's level, "thrown any away?", exact amounts, check everything. Nothing saves
// until Save is tapped, and Save is off until something says how much is left.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { ANA, json, mockApi } from "../test/mockApi";
import { setMedia } from "../test/setup";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); setMedia(false); });

const food = (over = {}) => ({ food: "Milk", category: "Dairy", unit: "L", expected: 1.5, expected_text: "1.5 L", available: 2, full_text: "2 L", days_left: 1,
  after_purchase: 2, last_check: "2026-12-18", ...over });
const SCREEN = { empty: false, foods: [food(), food({ food: "Rice", category: "Grains", unit: "kg", expected: 4, expected_text: "4 kg", available: 5, full_text: "5 kg", days_left: null, last_check: "2026-12-20" }),
  food({ food: "Curd", expected: 0, expected_text: "0 g", days_left: null, last_check: null })] };

function open(extra: Record<string, Response | (() => Response | Promise<Response>)> = {}, screenBody: unknown = SCREEN, address = "/pantry") {
  window.history.replaceState({}, "", address);
  const api = mockApi({ "GET /api/me": json(ANA), "GET /api/pantry": json(screenBody), "POST /api/pantry/check": json({ id: 1, left_text: "1 L" }, 201), ...extra });
  render(<App />);
  return { ...api, user: userEvent.setup() };
}
const checks = (api: ReturnType<typeof open>) => api.seen.filter((call) => call.method === "POST" && call.path.startsWith("/api/pantry/check"));
const tap = async (api: ReturnType<typeof open>, name: string | RegExp) => api.user.click(await screen.findByRole("button", { name }));
const level = (name: string) => screen.getByRole("radio", { name });

describe("the shelves", () => {
  it("say there is nothing to check before anything is bought", async () => {
    open({}, { empty: true, foods: [] });
    expect(await screen.findByRole("heading", { name: "Nothing to check yet" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Log a purchase" })).toHaveAttribute("href", "/bought");
  });

  it("start a new shelf for each type, and let only types with a single food share one", async () => {
    const one = (name: string, category: string) => food({ food: name, category });
    open({}, { empty: false, foods: [one("Milk", "Dairy"), one("Potato", "Vegetables"), one("Bread", "Bakery"), one("Curd", "Dairy"), one("Onion", "Vegetables"), one("Rice", "Grains")] });
    await screen.findByRole("button", { name: "Check everything (6 foods)" });
    const shelves = [...document.querySelectorAll(".shelf")].map((shelf) => [...shelf.querySelectorAll(".item__name")].map((name) => name.textContent));
    expect(shelves).toEqual([["Milk", "Curd"], ["Potato", "Onion"], ["Bread", "Rice"]]);
    expect(screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual(["Dairy", "Vegetables"]);
    expect(screen.getByRole("button", { name: /Bakery\s*Bread/ })).toBeInTheDocument(); // on the shared shelf each says its own type
  });

  it("say what should be left, how soon it goes off, and what was never checked", async () => {
    open();
    const dairy = await screen.findByRole("region", { name: "Dairy" });
    const [milk, curd] = within(dairy).getAllByRole("button").map((button) => button.textContent);
    expect(milk).toBe("Milk1.5 L1 day left");
    expect(curd).toBe("Curd0 gNot checked yet"); // nothing left, nothing to go off
    expect(screen.getByText("Last check: 20 Dec")).toBeInTheDocument();
  });
});

describe("checking one food", () => {
  it("saves nothing until Save, and Save is off until a level is chosen", async () => {
    const api = open();
    await tap(api, /^Milk/);
    expect(await screen.findByRole("heading", { name: "Milk" })).toHaveFocus();
    expect(screen.getByText("Full means 2 L. There should be 1.5 L left.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save check" })).toBeDisabled();
    await api.user.click(level("Half"));
    expect(screen.getByText("Not saved yet")).toBeInTheDocument();
    expect(checks(api)).toHaveLength(0);
    await tap(api, "Save check");
    expect(await screen.findByText("Saved: Milk, 1 L left.")).toHaveFocus();
    expect(checks(api)[0].body).toMatchObject({ food: "Milk", level: "half", waste: "nothing" });
    expect((checks(api)[0].body as { date: string }).date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(screen.queryByRole("heading", { name: "Milk" })).not.toBeInTheDocument();
  });

  it("sends what was thrown away with the level", async () => {
    const api = open();
    await tap(api, /^Milk/);
    await tap(api, "A little");
    expect(screen.getByRole("button", { name: "Save check" })).toBeDisabled(); // how much is left is still not said
    await api.user.click(level("Almost empty"));
    await tap(api, "Save check");
    await waitFor(() => expect(checks(api)).toHaveLength(1));
    expect(checks(api)[0].body).toMatchObject({ level: "almost_empty", waste: "a_little" });
  });

  it("saves exact amounts instead of a level: the last one touched counts", async () => {
    const api = open();
    await tap(api, /^Milk/);
    await api.user.click(await screen.findByText("Exact amount"));
    await api.user.click(level("Full"));
    await api.user.type(screen.getByLabelText("Left now (L)"), "0.75");
    expect(level("Full")).not.toBeChecked();
    await api.user.type(screen.getByLabelText("Thrown away (L)"), "0.25");
    await tap(api, "Save check");
    await waitFor(() => expect(checks(api)).toHaveLength(1));
    expect(checks(api)[0].body).toEqual({ food: "Milk", date: expect.any(String), left: 0.75, wasted: 0.25 });
  });

  it("puts the exact amounts aside when a level is chosen after them", async () => {
    const api = open();
    await tap(api, /^Milk/);
    await api.user.click(await screen.findByText("Exact amount"));
    await api.user.type(screen.getByLabelText("Left now (L)"), "0.75");
    await api.user.click(level("Finished"));
    expect(screen.getByLabelText("Left now (L)")).toHaveValue(null);
    await tap(api, "Save check");
    await waitFor(() => expect(checks(api)).toHaveLength(1));
    expect(checks(api)[0].body).toMatchObject({ level: "finished" });
  });

  it("explains when more is left and thrown away than there was, and keeps what was typed", async () => {
    const api = open({ "POST /api/pantry/check": json({ detail: "too_much" }, 422) });
    await tap(api, /^Milk/);
    await api.user.click(await screen.findByText("Exact amount"));
    await api.user.type(screen.getByLabelText("Left now (L)"), "2");
    await api.user.type(screen.getByLabelText("Thrown away (L)"), "1");
    await tap(api, "Save check");
    expect(await screen.findByRole("alert")).toHaveTextContent("Milk: 2 L left + 1 L thrown away is more than the 2 L you had.");
    expect(screen.getByLabelText("Left now (L)")).toHaveValue(2);
  });

  it("looks at the day picked when the check was another day", async () => {
    const api = open();
    await api.user.click(await screen.findByText("Checked on another day?"));
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-12-10" } });
    await waitFor(() => expect(api.seen.some((call) => call.path.includes("day=2026-12-10"))).toBe(true));
  });
});

describe("opened from Home's shelf", () => {
  it("goes straight to that food", async () => {
    open({}, SCREEN, "/pantry?food=Rice");
    expect(await screen.findByRole("heading", { name: "Rice" })).toBeInTheDocument();
  });
  it("shows the shelves for a food nobody has", async () => {
    open({}, SCREEN, "/pantry?food=Zorbo");
    expect(await screen.findByRole("button", { name: "Check everything (3 foods)" })).toBeInTheDocument();
  });
});

describe("check everything", () => {
  it("walks the foods one at a time with a count, then says how many were checked", async () => {
    const api = open();
    await tap(api, "Check everything (3 foods)");
    expect(await screen.findByText("1 of 3")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Milk" })).toHaveFocus();
    await api.user.click(level("Full"));
    await tap(api, "Save and next");
    expect(await screen.findByText("2 of 3")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Rice" })).toHaveFocus();
    expect(level("Full")).not.toBeChecked(); // the next food starts with nothing chosen
    await tap(api, "Skip this food");
    expect(await screen.findByText("3 of 3")).toBeInTheDocument();
    await api.user.click(level("Finished"));
    await tap(api, "Save and next");
    expect(await screen.findByText("All done: 2 foods checked.")).toBeInTheDocument();
    expect(checks(api).map((call) => (call.body as { food: string }).food)).toEqual(["Milk", "Curd"]);
  });

  it("does not answer the next food with the second tap of a double tap on Save", async () => {
    const api = open();
    await tap(api, "Check everything (3 foods)");
    await api.user.click(await screen.findByRole("radio", { name: "Full" }));
    await api.user.dblClick(screen.getByRole("button", { name: "Save and next" }));
    expect(await screen.findByText("2 of 3")).toBeInTheDocument();
    await api.user.click(screen.getByRole("button", { name: "Save and next" }));
    expect(checks(api)).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Rice" })).toBeInTheDocument();
  });

  it("stops when asked and goes back to the shelves without saving more", async () => {
    const api = open();
    await tap(api, "Check everything (3 foods)");
    await tap(api, "Stop");
    expect(await screen.findByRole("button", { name: "Check everything (3 foods)" })).toBeInTheDocument();
    expect(checks(api)).toHaveLength(0);
  });
});

describe("on a laptop", () => {
  it("keeps the shelves on the left while the food is checked on the right", async () => {
    setMedia(true);
    const api = open();
    const side = await screen.findByRole("complementary", { name: "Pantry check" });
    expect(await within(side).findByText("Tap a food on the shelf, or check them all.")).toBeInTheDocument();
    await tap(api, /^Milk/);
    expect(within(side).getByRole("heading", { name: "Milk" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Milk/ })).toHaveAttribute("aria-current", "true");
    await api.user.click(level("Half"));
    await tap(api, "Save check");
    expect(await within(side).findByText("Saved: Milk, 1 L left.")).toHaveFocus();
  });

  it("lets two short types share a row, each under its own name, and gives a phone one per row", async () => {
    setMedia(true);
    const some = (n: number, category: string) => Array.from({ length: n }, (_, i) => food({ food: `${category} ${i + 1}`, category }));
    open({}, { empty: false, foods: [...some(4, "Dairy"), ...some(2, "Fruits"), ...some(3, "Grains"), ...some(7, "Vegetables"), ...some(1, "Snacks"), ...some(1, "Spices")] }); // two lone foods share the last shelf
    await screen.findByRole("region", { name: "Dairy" });
    const rows = () => [...document.querySelectorAll(".pair")].map((row) => within(row as HTMLElement).getAllByRole("region").map((one) => one.querySelector("h2")?.textContent));
    expect(rows()).toEqual([["Dairy", "Fruits"]]); // four and two fill a row; three and seven do not fit in one
    expect(screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual(["Dairy", "Fruits", "Grains", "Vegetables"]);
    act(() => setMedia(false));
    expect(rows()).toEqual([]);
    expect(screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual(["Dairy", "Fruits", "Grains", "Vegetables"]);
  });

  it("lets the only lone food stand beside a short type on a laptop, under its own name, and on the shared shelf on a phone", async () => {
    setMedia(true);
    const one = (name: string, category: string) => food({ food: name, category });
    open({}, { empty: false, foods: [one("Spinach", "Vegetables"), one("Onion", "Vegetables"), one("Bread", "Bakery")] });
    const bakery = await screen.findByRole("region", { name: "Bakery" });
    expect(bakery.closest(".pair")).toContainElement(screen.getByRole("region", { name: "Vegetables" }));
    expect(document.querySelector(".shelf--mixed")).toBeNull();
    act(() => setMedia(false));
    expect(screen.queryByRole("region", { name: "Bakery" })).toBeNull();
    expect(screen.getByRole("button", { name: /Bakery\s*Bread/ })).toBeInTheDocument();
  });

  it("keeps a half-filled check, and the place in the queue, when a tablet is turned", async () => {
    setMedia(true);
    const api = open();
    await tap(api, "Check everything (3 foods)");
    await tap(api, "Skip this food");
    await api.user.click(level("Half"));
    await tap(api, "A little");
    for (const wide of [false, true]) {
      act(() => setMedia(wide));
      expect(screen.getByRole("heading", { level: 1, name: "Pantry check" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Rice" })).toBeInTheDocument();
      expect(screen.getByText("2 of 3")).toBeInTheDocument();
      expect(level("Half")).toBeChecked();
      expect(screen.getByRole("button", { name: "A little" })).toHaveAttribute("aria-pressed", "true");
    }
    expect(checks(api)).toHaveLength(0);
  });
});
