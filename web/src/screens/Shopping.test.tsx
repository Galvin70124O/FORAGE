// @vitest-environment jsdom
// BUILD_PLAN 2.8: the shopping list: tick items off, clear them, copy the text or send it on WhatsApp.
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { isoDate } from "../format";
import { ANA, json, mockApi } from "../test/mockApi";
import { setMedia } from "../test/setup";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); setMedia(false); });

const LIST = {
  empty: false, shown: true, reliable: true, weeks_to_go: null,
  items: [{ food: "Bread", amount: "1 loaf", category: "Bakery" }, { food: "Milk", amount: "2 litres", category: "Dairy" }, { food: "Rice", amount: "5 kg", category: "Grains" }],
  enough: [{ food: "Onion", category: "Vegetables" }],
};
const open = (shopping: unknown = LIST, foods: unknown[] = []) => {
  window.history.replaceState({}, "", "/shopping");
  return mockApi({ "GET /api/me": json(ANA), "GET /api/shopping/all": json({ shopping, pantry: { empty: false, foods } }) });
};
const row = (name: string) => screen.getByRole("checkbox", { name: new RegExp(`^${name}`) });

describe("the states before there is a list", () => {
  it("asks for a first purchase when nothing is logged", async () => {
    open({ empty: true, shown: false, reliable: false, items: [], enough: [], weeks_to_go: null });
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Start by logging what you buy" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Log a purchase" })).toHaveAttribute("href", "/bought");
  });

  it("asks for a first pantry check when purchases are logged but nothing was checked", async () => {
    open({ empty: false, shown: false, reliable: false, items: [], enough: [], weeks_to_go: null });
    render(<App />);
    expect(await screen.findByText("Your shopping list appears after your first pantry check.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Do a pantry check" })).toHaveAttribute("href", "/pantry");
  });

  it("says so when there is nothing to buy this week", async () => {
    open({ ...LIST, items: [] });
    render(<App />);
    expect(await screen.findByText("Nothing to buy this week.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Send on WhatsApp" })).not.toBeInTheDocument();
  });
});

describe("the list", () => {
  it("shows each food with how much to buy, and what to skip", async () => {
    open();
    render(<App />);
    const list = await screen.findByRole("list", { name: "Shopping list" });
    expect(within(list).getAllByRole("listitem").map((item) => item.textContent)).toEqual(["Bread1 loaf", "Milk2 litres", "Rice5 kg"]);
    expect(within(screen.getByRole("list", { name: "Skip this week" })).getByText("Onion")).toBeInTheDocument();
    expect(screen.getByText(/Amounts are your usual use for 7 days minus what you still have/)).toBeInTheDocument();
  });

  it("asks once for everything, for the phone's own day and language", async () => {
    const { seen } = open();
    render(<App />);
    await screen.findByRole("list", { name: "Shopping list" });
    const asked = seen.map((call) => call.path.replace(/\d{4}-\d{2}-\d{2}/, "DAY")).filter((path) => path.includes("DAY"));
    expect(asked).toEqual(["/api/shopping/all?today=DAY&lang=en"]);
  });

  it("shows how full a food to skip is, and guesses nothing when the pantry does not have it", async () => {
    const onion = { food: "Onion", category: "Vegetables", unit: "kg", expected: 1.5, expected_text: "1.5 kg", available: 2, full_text: "2 kg", days_left: 9, after_purchase: 2, last_check: null };
    const skipped = async () => within(await screen.findByRole("list", { name: "Skip this week" })).getByRole("listitem");
    open();
    const { unmount } = render(<App />);
    expect(await skipped()).toHaveTextContent(/^Onion$/);
    expect((await skipped()).querySelector(".pic__used")).toBeNull();
    unmount();
    open(LIST, [onion]);
    render(<App />);
    expect(await screen.findByText("1.5 kg")).toBeInTheDocument();
    expect((await skipped()).querySelector(".pic__used")).not.toBeNull();
  });

  it("sorts what to skip by type on a laptop, two short types to a row, and keeps a phone's on one shelf", async () => {
    setMedia(true);
    const enough = [["Curd", "Dairy"], ["Onion", "Vegetables"], ["Milk", "Dairy"], ["Potato", "Vegetables"], ["Rice", "Grains"]].map(([food, category]) => ({ food, category }));
    open({ ...LIST, enough });
    render(<App />);
    const types = () => screen.queryAllByRole("heading", { level: 3 }).map((heading) => heading.textContent);
    expect(await screen.findByRole("heading", { name: "Skip this week" })).toBeInTheDocument();
    expect(types()).toEqual(["Dairy", "Grains", "Vegetables"]); // the only lone food stands beside Dairy
    expect(document.querySelectorAll(".pair")).toHaveLength(1);
    expect(within(screen.getByRole("region", { name: "Grains" })).getByRole("link", { name: /Rice/ })).toBeInTheDocument();
    act(() => setMedia(false));
    expect(types()).toEqual([]);
    expect(within(screen.getByRole("list", { name: "Skip this week" })).getAllByRole("listitem")).toHaveLength(5);
  });

  it("says how long until the amounts are reliable when they are not yet", async () => {
    open({ ...LIST, reliable: false, weeks_to_go: 2 });
    render(<App />);
    expect(await screen.findByText(/the list gets more accurate after 2 more weeks/)).toBeInTheDocument();
  });
});

describe("ticking off", () => {
  it("sinks what is in the basket to the bottom, counts it, and keeps the keyboard on it", async () => {
    open();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("checkbox", { name: /^Bread/ }));
    expect(screen.getAllByRole("checkbox").map((box) => box.closest("li")?.textContent)).toEqual(["Milk2 litres", "Rice5 kg", "Bread1 loaf"]);
    expect(screen.getByText("1 of 3 in the basket")).toBeInTheDocument();
    expect(row("Bread")).toHaveFocus();
    await user.keyboard(" "); // back out of the basket, and back to its place
    expect(screen.getAllByRole("checkbox")[0]).toBe(row("Bread"));
    expect(row("Bread")).toHaveFocus();
  });

  it("keeps a tick for the rest of the day, on this device", async () => {
    open();
    const user = userEvent.setup();
    const { unmount } = render(<App />);
    await user.click(await screen.findByRole("checkbox", { name: /^Milk/ }));
    expect(row("Milk")).toBeChecked();
    unmount();
    render(<App />);
    expect(await screen.findByRole("checkbox", { name: /^Milk/ })).toBeChecked();
    expect(row("Bread")).not.toBeChecked();
  });

  it("forgets yesterday's ticks", async () => {
    open();
    const yesterday = isoDate(new Date(Date.now() - 86_400_000));
    window.localStorage.setItem(`forage-shop-${yesterday}`, JSON.stringify({ ticked: ["Milk"], cleared: ["Bread"] }));
    render(<App />);
    expect(await screen.findByRole("checkbox", { name: /^Milk/ })).not.toBeChecked();
    expect(row("Bread")).toBeInTheDocument();
  });

  it("clears the ticked items and keeps them cleared after a reload", async () => {
    open();
    const user = userEvent.setup();
    const { unmount } = render(<App />);
    await user.click(await screen.findByRole("checkbox", { name: /^Milk/ }));
    await user.click(row("Rice"));
    await user.click(screen.getByRole("button", { name: "Clear ticked items (2)" }));
    expect(screen.queryByRole("checkbox", { name: /^Milk/ })).not.toBeInTheDocument();
    expect(row("Bread")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Clear ticked/ })).not.toBeInTheDocument();
    unmount();
    render(<App />);
    expect(await screen.findByRole("checkbox", { name: /^Bread/ })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /^Milk/ })).not.toBeInTheDocument();
  });

  it("says everything is ticked off once the last item is cleared", async () => {
    open({ ...LIST, items: [LIST.items[0]] });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("checkbox", { name: /^Bread/ }));
    await user.click(screen.getByRole("button", { name: "Clear ticked items (1)" }));
    expect(screen.getByText("Everything on the list is ticked off.")).toBeInTheDocument();
    expect(screen.queryByText("Nothing to buy this week.")).not.toBeInTheDocument();
  });
});

describe("sharing", () => {
  const TEXT = "Shopping list (FORAGE)\n- Bread: 1 loaf\n- Milk: 2 litres\n- Rice: 5 kg";

  it("sends exactly the list on WhatsApp", async () => {
    open();
    render(<App />);
    const link = await screen.findByRole("link", { name: "Send on WhatsApp" });
    expect(link).toHaveAttribute("href", "https://wa.me/?text=" + encodeURIComponent(TEXT));
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });

  it("shows the text to select by hand only when copying is refused", async () => {
    open();
    const user = userEvent.setup();
    render(<App />);
    const copy = await screen.findByRole("button", { name: "Copy list" });
    expect(screen.queryByTestId("share-text")).not.toBeInTheDocument();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("refused"));
    await user.click(copy);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not copy. Select the text below instead.");
    expect(screen.getByTestId("share-text").textContent).toBe(TEXT);
  });

  it("leaves cleared items out of the text, as the Streamlit page does", async () => {
    open();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("checkbox", { name: /^Milk/ }));
    await user.click(screen.getByRole("button", { name: "Clear ticked items (1)" }));
    expect(screen.getByRole("link", { name: "Send on WhatsApp" })).toHaveAttribute("href", expect.stringContaining(encodeURIComponent("Shopping list (FORAGE)\n- Bread: 1 loaf\n- Rice: 5 kg")));
  });

  it("copies the text", async () => {
    open();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Copy list" }));
    expect(await navigator.clipboard.readText()).toBe(TEXT);
    expect(await screen.findByText("Copied")).toBeInTheDocument();
  });
});
