// @vitest-environment jsdom
// BUILD_PLAN 2.8: the shopping list: tick items off, clear them, copy the text or send it on WhatsApp.
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { isoDate } from "../format";
import { ANA, json, mockApi } from "../test/mockApi";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const LIST = {
  empty: false, shown: true, reliable: true, weeks_to_go: null,
  items: [{ food: "Bread", amount: "1 loaf", category: "Bakery" }, { food: "Milk", amount: "2 litres", category: "Dairy" }, { food: "Rice", amount: "5 kg", category: "Grains" }],
  enough: [{ food: "Onion", category: "Vegetables" }],
};
const open = (body: unknown = LIST) => {
  window.history.replaceState({}, "", "/shopping");
  return mockApi({ "GET /api/me": json(ANA), "GET /api/shopping": json(body) });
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
    const list = await screen.findByRole("list", { name: "Buy" });
    expect(within(list).getAllByRole("listitem").map((item) => item.textContent)).toEqual(["Bread1 loaf", "Milk2 litres", "Rice5 kg"]);
    await userEvent.setup().click(screen.getByText(/Skip this week \(1\)/));
    expect(screen.getByText("You have enough Onion, skip it this week.")).toBeInTheDocument();
  });

  it("says how long until the amounts are reliable when they are not yet", async () => {
    open({ ...LIST, reliable: false, weeks_to_go: 2 });
    render(<App />);
    expect(await screen.findByText(/the list gets more accurate after 2 more weeks/)).toBeInTheDocument();
  });
});

describe("ticking off", () => {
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

  it("shows the text that will be sent, and a WhatsApp link with exactly that text", async () => {
    open();
    render(<App />);
    const link = await screen.findByRole("link", { name: "Send on WhatsApp" });
    expect(link).toHaveAttribute("href", "https://wa.me/?text=" + encodeURIComponent(TEXT));
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
    expect(screen.getByTestId("share-text").textContent).toBe(TEXT);
  });

  it("leaves cleared items out of the text, as the Streamlit page does", async () => {
    open();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("checkbox", { name: /^Milk/ }));
    await user.click(screen.getByRole("button", { name: "Clear ticked items (1)" }));
    expect(screen.getByTestId("share-text").textContent).toBe("Shopping list (FORAGE)\n- Bread: 1 loaf\n- Rice: 5 kg");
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
