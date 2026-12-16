// @vitest-environment jsdom
// BUILD_PLAN 2.7: the pantry check: four level buttons, "thrown any away?", exact amounts, check everything.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { ANA, json, mockApi } from "../test/mockApi";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const food = (over = {}) => ({ food: "Milk", category: "Dairy", unit: "L", expected: 1.5, expected_text: "1.5 L", available: 2, full_text: "2 L", days_left: 1, ...over });
const SCREEN = { empty: false, foods: [food(), food({ food: "Rice", category: "Grains", unit: "kg", expected: 4, expected_text: "4 kg", available: 5, full_text: "5 kg", days_left: null }),
  food({ food: "Curd", expected: 0, expected_text: "0 g", days_left: null })] };

function open(extra: Record<string, Response | (() => Response | Promise<Response>)> = {}, screenBody: unknown = SCREEN) {
  window.history.replaceState({}, "", "/pantry");
  return mockApi({ "GET /api/me": json(ANA), "GET /api/pantry": json(screenBody), "POST /api/pantry/check": json({ id: 1, left_text: "1 L" }, 201), ...extra });
}
const checks = (api: ReturnType<typeof open>) => api.seen.filter((call) => call.method === "POST" && call.path.startsWith("/api/pantry/check"));
const SLOW_ENOUGH = 450; // the card ignores taps for a moment after it appears (see Pantry.tsx SETTLE_MS)
const settle = () => new Promise((resolve) => setTimeout(resolve, SLOW_ENOUGH));

describe("the list", () => {
  it("says there is nothing to check before anything is bought", async () => {
    open({}, { empty: true, foods: [] });
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Nothing to check yet" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Log a purchase" })).toHaveAttribute("href", "/bought");
  });

  it("lists each food with what should be left and how soon it goes off, grouped by type", async () => {
    open();
    render(<App />);
    expect(await screen.findByRole("button", { name: "Check everything (3 foods)" })).toBeInTheDocument();
    const dairy = screen.getByRole("region", { name: "Dairy" });
    expect(within(dairy).getAllByRole("button").map((button) => button.textContent)).toEqual(["Milk", "Curd"]);
    expect(dairy).toHaveTextContent("1.5 L");
    expect(dairy).toHaveTextContent("1 day left");
    expect(within(screen.getByRole("region", { name: "Grains" })).getByText("No date")).toBeInTheDocument();
    expect(dairy).not.toHaveTextContent("0 g No date"); // nothing left, nothing to go off: no chip
  });
});

describe("checking one food", () => {
  it("saves the level tapped, for today, and says how much is left", async () => {
    const api = open();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Milk" }));
    expect(await screen.findByRole("heading", { name: "Milk" })).toBeInTheDocument();
    expect(screen.getByText(/Full means 2 L/)).toBeInTheDocument();
    await settle();
    await user.click(screen.getByRole("button", { name: "Half" }));
    expect(await screen.findByText("Saved: Milk, 1 L left.")).toHaveAttribute("role", "status");
    expect(checks(api)[0].body).toMatchObject({ food: "Milk", level: "half", waste: "nothing" });
    expect((checks(api)[0].body as { date: string }).date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(screen.queryByRole("heading", { name: "Milk" })).not.toBeInTheDocument();
  });

  it("sends what was thrown away with the level", async () => {
    const api = open();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Milk" }));
    await user.click(await screen.findByRole("button", { name: "A little" }));
    await settle();
    await user.click(screen.getByRole("button", { name: "Almost empty" }));
    await waitFor(() => expect(checks(api)).toHaveLength(1));
    expect(checks(api)[0].body).toMatchObject({ level: "almost_empty", waste: "a_little" });
  });

  it("saves exact amounts instead of a level", async () => {
    const api = open();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Milk" }));
    await user.click(await screen.findByText("Exact amount"));
    const left = screen.getByLabelText("Left now (L)");
    expect(left).toHaveValue(1.5); // what should be left, to correct rather than type from nothing
    await user.clear(left);
    await user.type(left, "0.75");
    await user.type(screen.getByLabelText("Thrown away (L)"), "0.25");
    await user.click(screen.getByRole("button", { name: "Save check" }));
    await waitFor(() => expect(checks(api)).toHaveLength(1));
    expect(checks(api)[0].body).toMatchObject({ food: "Milk", left: 0.75, wasted: 0.25 });
    expect(checks(api)[0].body).not.toHaveProperty("level");
  });

  it("explains when more is left and thrown away than there was, and keeps the card", async () => {
    open({ "POST /api/pantry/check": json({ detail: "too_much" }, 422) });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Milk" }));
    await user.click(await screen.findByText("Exact amount"));
    await user.clear(screen.getByLabelText("Left now (L)"));
    await user.type(screen.getByLabelText("Left now (L)"), "2");
    await user.type(screen.getByLabelText("Thrown away (L)"), "1");
    await user.click(screen.getByRole("button", { name: "Save check" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Milk: 2 L left + 1 L thrown away is more than the 2 L you had.");
    expect(screen.getByRole("heading", { name: "Milk" })).toBeInTheDocument();
  });

  it("looks at the day picked when the check was another day", async () => {
    const api = open();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByText("Checked on another day?"));
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-12-10" } });
    await waitFor(() => expect(api.seen.some((call) => call.path.includes("day=2026-12-10"))).toBe(true));
  });
});

describe("check everything", () => {
  it("walks the foods one at a time with a count, then says how many were checked", async () => {
    const api = open();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Check everything (3 foods)" }));
    expect(await screen.findByText("1 of 3")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Milk" })).toBeInTheDocument();
    await settle();
    await user.click(screen.getByRole("button", { name: "Full" }));
    expect(await screen.findByText("2 of 3")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Rice" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Skip this food" }));
    expect(await screen.findByText("3 of 3")).toBeInTheDocument();
    await settle();
    await user.click(screen.getByRole("button", { name: "Finished" }));
    expect(await screen.findByText("All done: 2 foods checked.")).toBeInTheDocument();
    expect(checks(api).map((call) => (call.body as { food: string }).food)).toEqual(["Milk", "Curd"]);
  });

  it("does not answer the next food with a second tap that arrives just after the card changed", async () => {
    const api = open();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Check everything (3 foods)" }));
    await settle();
    await user.click(await screen.findByRole("button", { name: "Full" })); // Milk
    expect(await screen.findByText("2 of 3")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Full" })); // the second tap of a double tap: now Rice's button
    await settle();
    expect(checks(api)).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Rice" })).toBeInTheDocument();
    expect(screen.queryByText("3 of 3")).not.toBeInTheDocument();
  });

  it("saves one check when a level is tapped twice while the first is still on its way", async () => {
    let release: (value: Response) => void = () => {};
    const slow = () => new Promise<Response>((resolve) => { release = resolve; });
    const api = open({ "POST /api/pantry/check": slow });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Check everything (3 foods)" }));
    await settle();
    await user.dblClick(await screen.findByRole("button", { name: "Full" }));
    expect(checks(api)).toHaveLength(1);
    release(json({ id: 1, left_text: "2 L" }, 201));
    expect(await screen.findByText("2 of 3")).toBeInTheDocument();
    expect(checks(api)).toHaveLength(1);
  });

  it("stops when asked and goes back to the list without saving more", async () => {
    const api = open();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Check everything (3 foods)" }));
    await user.click(await screen.findByRole("button", { name: "Stop" }));
    expect(await screen.findByRole("button", { name: "Check everything (3 foods)" })).toBeInTheDocument();
    expect(checks(api)).toHaveLength(0);
  });
});
