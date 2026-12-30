// @vitest-environment jsdom
// BUILD_PLAN 2.9: My data. Rows can be changed or deleted, a delete has a 10-second Undo, and files go in and out as CSV.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { isoDate } from "../format";
import { ANA, json, mockApi, noContent } from "../test/mockApi";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const buy = (id: number, over = {}) => ({ id, date: "2026-12-10", food: "Milk", category: "Dairy", quantity: 2, unit: "L", total_price: 120, shelf_life_days: 5, ...over });
const look = (id: number, over = {}) => ({ id, date: "2026-12-11", food: "Rice", category: "Grains", unit: "kg", remaining: 4, wasted: 0.5, shelf_life_days: 180, ...over });

/** The server in miniature: lists that change as rows are deleted and put back, so a reload shows the truth. */
function open(purchases: object[] = [buy(1), buy(2, { food: "Rice", date: "2026-12-12", quantity: 5, unit: "kg", total_price: null })], checks: object[] = [look(9)], extra: Record<string, Response | (() => Response | Promise<Response>)> = {}) {
  window.history.replaceState({}, "", "/data");
  let bought = [...purchases];
  let looked = [...checks];
  const gone = (list: object[], id: number) => list.filter((row) => (row as { id: number }).id !== id);
  const routes: Record<string, Response | (() => Response | Promise<Response>)> = {
    "GET /api/me": json(ANA),
    "GET /api/purchases": () => json(bought),
    "GET /api/checks": () => json(looked),
    "POST /api/data/restore": () => { bought = [...purchases]; looked = [...checks]; return json({ restored: 2 }); },
  };
  for (const row of purchases as { id: number }[]) routes[`DELETE /api/purchases/${row.id}`] = () => { bought = gone(bought, row.id); return noContent(); };
  for (const row of checks as { id: number }[]) routes[`DELETE /api/checks/${row.id}`] = () => { looked = gone(looked, row.id); return noContent(); };
  Object.assign(routes, extra); // a test's own answer wins
  return mockApi(routes);
}
const calls = (api: ReturnType<typeof open>, method: string, prefix: string) => api.seen.filter((call) => call.method === method && call.path.startsWith(prefix));

describe("the lists", () => {
  it("says what to do first when nothing is logged", async () => {
    open([], []);
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Start by logging what you buy" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Log a purchase" })).toHaveAttribute("href", "/bought");
  });

  it("lists purchases newest first with the amount and what was paid", async () => {
    open();
    render(<App />);
    const list = await screen.findByRole("list", { name: "Purchases" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("Rice");
    expect(rows[0]).toHaveTextContent("5 kg");
    expect(rows[1]).toHaveTextContent("Milk");
    expect(rows[1]).toHaveTextContent("2 L");
    expect(rows[1]).toHaveTextContent("₹120");
  });

  it("draws the food of every row, one typed by hand by its category", async () => {
    open([buy(1), buy(2, { food: "Grandma's special", category: "Dairy" })]);
    render(<App />);
    const rows = within(await screen.findByRole("list", { name: "Purchases" })).getAllByRole("listitem");
    for (const row of rows) expect(row.querySelector(".pic svg")).not.toBeNull();
  });

  it("shows pantry checks on their own tab", async () => {
    open();
    render(<App />);
    await userEvent.click(await screen.findByRole("tab", { name: "Pantry checks" }));
    const row = within(await screen.findByRole("list", { name: "Pantry checks" })).getByRole("listitem");
    expect(row).toHaveTextContent("Rice");
    expect(row).toHaveTextContent("4 kg left");
    expect(row).toHaveTextContent("0.5 kg thrown away");
  });

  it("shows fifty rows and the rest when asked", async () => {
    open(Array.from({ length: 60 }, (_, n) => buy(n + 1, { food: `Food ${n + 1}`, date: "2026-11-01" })));
    render(<App />);
    const list = await screen.findByRole("list", { name: "Purchases" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(50);
    await userEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(within(list).getAllByRole("listitem")).toHaveLength(60);
    expect(screen.queryByRole("button", { name: "Show more" })).not.toBeInTheDocument();
  });
});

describe("delete and undo", () => {
  it("removes the row at once and offers Undo", async () => {
    const api = open();
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /^Delete Milk/ }));
    await waitFor(() => expect(screen.queryByText("Milk")).not.toBeInTheDocument());
    expect(calls(api, "DELETE", "/api/purchases/1")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent("Deleted 1 purchase.");
  });

  it("puts the row back, exactly as it was, when Undo is tapped", async () => {
    const api = open();
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /^Delete Milk/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
    expect(await screen.findByText("Milk")).toBeInTheDocument();
    const restore = calls(api, "POST", "/api/data/restore")[0];
    expect(restore.body).toEqual({ kind: "purchases", rows: [buy(1)] });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument());
  });

  it("counts deletes in a row and undoes them in one request", async () => {
    const api = open();
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /^Delete Milk/ }));
    await userEvent.click(await screen.findByRole("button", { name: /^Delete Rice/ }));
    expect(screen.getByRole("status")).toHaveTextContent("Deleted 2 purchases.");
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(calls(api, "POST", "/api/data/restore")).toHaveLength(1));
    expect((calls(api, "POST", "/api/data/restore")[0].body as { rows: unknown[] }).rows).toHaveLength(2);
  });

  it("takes Undo away after ten seconds and the delete stays", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    open();
    render(<App />);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(await screen.findByRole("button", { name: /^Delete Milk/ }));
    // The ten seconds start when the delete is answered: wait for the bar, or the clock jumps before there is a timer.
    await screen.findByRole("button", { name: "Undo" });
    await act(async () => {}); // and let React run the effect that starts it
    await act(async () => { vi.advanceTimersByTime(5_000); }); // real time counts too (shouldAdvanceTime), hence the margin
    expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();
    await act(async () => { vi.advanceTimersByTime(5_500); });
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
    expect(screen.queryByText("Milk")).not.toBeInTheDocument();
  });

  it("deletes a pantry check the same way", async () => {
    const api = open();
    render(<App />);
    await userEvent.click(await screen.findByRole("tab", { name: "Pantry checks" }));
    await userEvent.click(await screen.findByRole("button", { name: /^Delete Rice/ }));
    expect(calls(api, "DELETE", "/api/checks/9")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent("Deleted 1 pantry check.");
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(calls(api, "POST", "/api/data/restore")[0].body).toEqual({ kind: "checks", rows: [look(9)] }));
  });

  it("keeps the row and says so when the delete does not go through", async () => {
    open(undefined, undefined, { "DELETE /api/purchases/1": json({ detail: "server_error" }, 500) });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /^Delete Milk/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The request did not go through.");
    expect(screen.getByText("Milk")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
  });
});

describe("change", () => {
  it("sends only what was changed and shows the new value", async () => {
    const api = open(undefined, undefined, { "PATCH /api/purchases/1": noContent() });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /^Change Milk/ }));
    const quantity = screen.getByLabelText("Quantity");
    expect(quantity).toHaveValue(2);
    fireEvent.change(quantity, { target: { value: "3" } });
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls(api, "PATCH", "/api/purchases/1")[0].body).toEqual({ quantity: 3 }));
    expect(await screen.findByRole("status")).toHaveTextContent("Saved.");
  });

  it("can clear the price", async () => {
    const api = open(undefined, undefined, { "PATCH /api/purchases/1": noContent() });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /^Change Milk/ }));
    fireEvent.change(screen.getByLabelText("Paid (₹)"), { target: { value: "" } });
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls(api, "PATCH", "/api/purchases/1")[0].body).toEqual({ total_price: null }));
  });

  it("changes a pantry check's amounts", async () => {
    const api = open(undefined, undefined, { "PATCH /api/checks/9": noContent() });
    render(<App />);
    await userEvent.click(await screen.findByRole("tab", { name: "Pantry checks" }));
    await userEvent.click(await screen.findByRole("button", { name: /^Change Rice/ }));
    fireEvent.change(screen.getByLabelText("Left"), { target: { value: "2" } });
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls(api, "PATCH", "/api/checks/9")[0].body).toEqual({ remaining: 2 }));
  });

  it("does not offer to save when nothing changed, and Cancel closes the form", async () => {
    open();
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /^Change Milk/ }));
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByLabelText("Quantity")).not.toBeInTheDocument();
  });

  it("keeps the form open with the sentence when the server refuses", async () => {
    open(undefined, undefined, { "PATCH /api/purchases/1": json({ detail: "server_error" }, 500) });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /^Change Milk/ }));
    fireEvent.change(screen.getByLabelText("Quantity"), { target: { value: "3" } });
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The request did not go through.");
    expect(screen.getByLabelText("Quantity")).toHaveValue(3);
  });
});

describe("a purchase's day and unit", () => {
  const change = async (purchase: object, extra: Record<string, Response> = { "PATCH /api/purchases/1": noContent() }) => {
    const api = open([purchase], undefined, extra);
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /^Change Milk/ }));
    return api;
  };
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const save = () => userEvent.click(screen.getByRole("button", { name: "Save" }));
  const patches = (api: ReturnType<typeof open>) => calls(api, "PATCH", "/api/purchases/1").map((call) => call.body);
  const daysAhead = (n: number) => { const day = new Date(); day.setDate(day.getDate() + n); return isoDate(day); };

  it("sends the corrected day and unit, and nothing else", async () => {
    const api = await change(buy(1));
    expect(screen.getByLabelText("Date")).toHaveValue("2026-12-10");
    expect(screen.getByLabelText("Date")).toHaveAttribute("max", daysAhead(0));
    type("Date", "2026-12-08");
    await userEvent.selectOptions(screen.getByLabelText("Unit"), "ml");
    await save();
    await waitFor(() => expect(patches(api)).toEqual([{ date: "2026-12-08", unit: "ml" }]));
  });

  it.each([["a day that has not come", daysAhead(1), "That day has not come yet."], ["a day before 2000", "1999-12-31", "Choose a date from the year 2000 or later."]])(
    "refuses %s without asking the server", async (_, day, words) => {
      const api = await change(buy(1));
      type("Date", day);
      await save();
      expect(await screen.findByRole("alert")).toHaveTextContent(words);
      expect(screen.getByLabelText("Date")).toHaveValue(day);
      expect(patches(api)).toEqual([]);
    });

  it("takes today and the first day of 2000", async () => {
    const api = await change(buy(1, { date: "2026-12-01" }));
    type("Date", "2000-01-01");
    await save();
    await waitFor(() => expect(patches(api)).toEqual([{ date: "2000-01-01" }]));
    await userEvent.click(screen.getByRole("button", { name: /^Change Milk/ }));
    type("Date", daysAhead(0));
    await save();
    await waitFor(() => expect(patches(api).at(-1)).toEqual({ date: daysAhead(0) }));
  });

  it("does not save an empty day", async () => {
    await change(buy(1));
    type("Date", "");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("lets the amount be corrected on a row dated tomorrow, which I bought allows", async () => {
    const api = await change(buy(1, { date: daysAhead(1) }));
    type("Quantity", "3");
    await save();
    await waitFor(() => expect(patches(api)).toEqual([{ quantity: 3 }]));
  });

  it("says so when it is the server that refuses the day", async () => {
    await change(buy(1), { "PATCH /api/purchases/1": json({ detail: "future_date" }, 422) });
    type("Date", "2026-12-08");
    await save();
    expect(await screen.findByRole("alert")).toHaveTextContent("That day has not come yet.");
  });

  it.each([["of its own", "tray", "tray"], ["missing", null, ""]])("keeps a unit that is %s while something else changes", async (_, unit, shown) => {
    const api = await change(buy(1, { unit }));
    expect(screen.getByLabelText("Unit")).toHaveValue(shown);
    type("Quantity", "3");
    await save();
    await waitFor(() => expect(patches(api)).toEqual([{ quantity: 3 }]));
  });

  it("are not offered for a pantry check", async () => {
    open();
    render(<App />);
    await userEvent.click(await screen.findByRole("tab", { name: "Pantry checks" }));
    await userEvent.click(await screen.findByRole("button", { name: /^Change Rice/ }));
    expect(screen.getByLabelText("Left")).toBeInTheDocument();
    expect(screen.queryByLabelText("Date")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Unit")).not.toBeInTheDocument();
  });
});

describe("the editor", () => {
  it("gives the focus back to the row's Change button on Cancel and on Save", async () => {
    open(undefined, undefined, { "PATCH /api/purchases/1": noContent() });
    render(<App />);
    const button = await screen.findByRole("button", { name: /^Change Milk/ });
    await userEvent.click(button);
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(button).toHaveFocus();
    await userEvent.click(button);
    fireEvent.change(screen.getByLabelText("Quantity"), { target: { value: "3" } });
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(button).toHaveFocus());
  });

  it("closes when another tab is chosen, even if a row there has the same number", async () => {
    open([buy(9)], [look(9)]);
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /^Change Milk/ }));
    await userEvent.click(screen.getByRole("tab", { name: "Pantry checks" }));
    await screen.findByRole("button", { name: /^Change Rice/ });
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
  });

  it("of another row stays open when a slow save comes back", async () => {
    let answer = (_: Response) => {};
    open(undefined, undefined, { "PATCH /api/purchases/1": () => new Promise<Response>((resolve) => { answer = resolve; }) });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /^Change Milk/ }));
    fireEvent.change(screen.getByLabelText("Quantity"), { target: { value: "3" } });
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await userEvent.click(screen.getByRole("button", { name: /^Change Rice/ }));
    await act(async () => answer(noContent()));
    expect(await screen.findByRole("status")).toHaveTextContent("Saved.");
    expect(screen.getByLabelText("Quantity")).toHaveValue(5);
  });

  it("does not turn an old value back into a change when the list is refreshed under it", async () => {
    let milk = buy(1);
    const api = open(undefined, undefined, {
      "GET /api/purchases": () => json([milk]), "PATCH /api/purchases/1": () => { milk = buy(1, { unit: "ml" }); return noContent(); },
    });
    let refreshed = () => {};
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /^Change Milk/ }));
    await userEvent.selectOptions(screen.getByLabelText("Unit"), "ml");
    api.routes["GET /api/purchases"] = () => new Promise<Response>((resolve) => { refreshed = () => resolve(json([milk])); });
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByRole("status");
    await userEvent.click(screen.getByRole("button", { name: /^Change Milk/ })); // before the new list is in
    await act(async () => refreshed());
    fireEvent.change(screen.getByLabelText("Quantity"), { target: { value: "3" } });
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls(api, "PATCH", "/api/purchases/1").at(-1)!.body).toEqual({ quantity: 3 }));
  });
});

describe("foods", () => {
  const MILK = { id: 9, name: "Milk", category: "Dairy", unit: "L", shelf_life_days: 5 };
  const RICE = { id: 2, name: "Rice", category: "Grains", unit: "kg", shelf_life_days: null };
  const ODD = { id: 3, name: "bun", category: "Frozen", unit: null, shelf_life_days: 1 };
  const BARE = { id: 4, name: "Zest", category: null, unit: null, shelf_life_days: null };

  /** The foods list, where a PATCH really changes the food unless a test gives its own answer. */
  const openFoods = async (list: object[] = [RICE, MILK, ODD, BARE], extra: Parameters<typeof open>[2] = {}, purchases?: object[]) => {
    let foods = [...list] as (typeof MILK)[];
    const patch = (id: number) => () => {
      const change = api.seen.filter((call) => call.method === "PATCH").at(-1)!.body as object;
      foods = foods.map((food) => (food.id === id ? { ...food, ...change } : food));
      return noContent();
    };
    const api: ReturnType<typeof open> = open(purchases, undefined, {
      "GET /api/foods": () => json(foods), ...Object.fromEntries(foods.map(({ id }) => [`PATCH /api/foods/${id}`, patch(id)])), ...extra });
    render(<App />);
    await userEvent.click(await screen.findByRole("tab", { name: "Foods" }));
    return api;
  };
  const change = async (food: string) => userEvent.click(await screen.findByRole("button", { name: `Change ${food}` }));
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const saveButton = () => screen.getByRole("button", { name: "Save" });
  const save = () => userEvent.click(saveButton());
  const patches = (api: ReturnType<typeof open>) => calls(api, "PATCH", "/api/foods/").map((call) => [call.path, call.body]);
  const rows = async () => within(await screen.findByRole("list", { name: "Foods" })).getAllByRole("listitem");

  it("stand between Pantry checks and Files", async () => {
    open();
    render(<App />);
    expect((await screen.findAllByRole("tab")).map((tab) => tab.textContent)).toEqual(["Purchases", "Pantry checks", "Foods", "Files"]);
  });

  it("are listed by name, each with its picture, type and shelf life", async () => {
    await openFoods();
    const list = await rows();
    expect(list.map((row) => row.querySelector(".datarow__food")!.textContent)).toEqual(["bun", "Milk", "Rice", "Zest"]);
    expect(list[0]).toHaveTextContent("Frozen · Stays good 1 day");
    expect(list[1]).toHaveTextContent("Dairy · Stays good 5 days");
    expect(list[2]).toHaveTextContent("Grains · Shelf life not set");
    expect(list[3]).toHaveTextContent("Other · Shelf life not set");
    for (const row of list) expect(row.querySelector(".pic svg")).not.toBeNull();
  });

  it("say so when there are none", async () => {
    await openFoods([]);
    expect(await screen.findByText("Nothing here yet.")).toBeInTheDocument();
  });

  it("show fifty and the rest when asked", async () => {
    await openFoods(Array.from({ length: 60 }, (_, n) => ({ ...RICE, id: n + 1, name: `Food ${n + 1}` })));
    expect(await rows()).toHaveLength(50);
    await userEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(await rows()).toHaveLength(60);
  });

  it("send only what was changed, then refresh every list that shows the name", async () => {
    const api = await openFoods();
    await change("Milk");
    type("Name", "  Full   cream milk ");
    await save();
    expect(await screen.findByText("Full cream milk")).toBeInTheDocument();
    expect(patches(api)).toEqual([["/api/foods/9", { name: "Full cream milk" }]]);
    expect(screen.getByRole("status")).toHaveTextContent("Saved.");
    expect(calls(api, "GET", "/api/purchases")).toHaveLength(2);
    expect(calls(api, "GET", "/api/checks")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Change Full cream milk" })).toHaveFocus();
  });

  it("can change type and days together", async () => {
    const api = await openFoods();
    await change("Rice");
    await userEvent.selectOptions(screen.getByLabelText("Type of food"), "Pulses");
    type("Days it stays good", "0");
    await save();
    await waitFor(() => expect(patches(api)).toEqual([["/api/foods/2", { category: "Pulses", shelf_life_days: 0 }]]));
  });

  it.each([["not on the list", ODD, "Frozen"], ["missing", BARE, "Other"]])("keep a type that is %s while something else changes", async (_, food, shown) => {
    const api = await openFoods();
    await change(food.name);
    expect(screen.getByLabelText("Type of food")).toHaveValue(shown);
    expect(within(screen.getByLabelText("Type of food")).getAllByRole("option", { name: shown })).toHaveLength(1);
    type("Name", "Bagel");
    await save();
    await waitFor(() => expect(patches(api)).toEqual([[`/api/foods/${food.id}`, { name: "Bagel" }]]));
  });

  it("take a name that differs only in capitals, but not one that differs only in spaces", async () => {
    const api = await openFoods();
    await change("Milk");
    type("Name", " Milk  ");
    expect(saveButton()).toBeDisabled();
    type("Name", "milk");
    await save();
    await waitFor(() => expect(patches(api)).toEqual([["/api/foods/9", { name: "milk" }]]));
  });

  it("refuse a blank name", async () => {
    await openFoods();
    await change("Milk");
    type("Name", "   ");
    expect(saveButton()).toBeDisabled();
  });

  it("say which name is taken and keep what was typed", async () => {
    await openFoods(undefined, { "PATCH /api/foods/9": json({ detail: "conflict" }, 409) });
    await change("Milk");
    type("Name", "Rice");
    type("Days it stays good", "7");
    await save();
    expect(await screen.findByRole("alert")).toHaveTextContent("You already have a food called Rice. Choose another name.");
    expect(screen.getByLabelText("Name")).toHaveValue("Rice");
    expect(screen.getByLabelText("Days it stays good")).toHaveValue(7);
  });

  it.each(["3651", "-1", "2.5", ""])("refuse %j days where a number was set", async (days) => {
    const api = await openFoods();
    await change("Milk");
    type("Days it stays good", days);
    await save();
    expect(await screen.findByRole("alert")).toHaveTextContent("Days must be a whole number from 0 to 3650.");
    expect(patches(api)).toEqual([]);
  });

  it("keep the form and say so when the reply is lost", async () => {
    await openFoods(undefined, { "PATCH /api/foods/9": () => Promise.reject(new TypeError("Failed to fetch")) });
    await change("Milk");
    type("Name", "Doodh");
    await save();
    expect(await screen.findByRole("alert")).toHaveTextContent("The request did not go through.");
    expect(screen.getByLabelText("Name")).toHaveValue("Doodh");
  });

  it("send a double tap once", async () => {
    const api = await openFoods();
    await change("Milk");
    type("Name", "Doodh");
    await userEvent.dblClick(saveButton());
    await screen.findByText("Doodh");
    expect(patches(api)).toHaveLength(1);
  });

  it("close the editor when another tab is chosen", async () => {
    await openFoods();
    await change("Milk");
    await userEvent.click(screen.getByRole("tab", { name: "Pantry checks" }));
    await userEvent.click(screen.getByRole("tab", { name: "Foods" }));
    await rows();
    expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();
  });

  it("keep a renamed food and the focus on screen when it now sorts after the first fifty", async () => {
    await openFoods(Array.from({ length: 60 }, (_, n) => ({ ...RICE, id: n + 1, name: `Food ${n + 1}` })));
    await change("Food 1");
    type("Name", "Zucchini");
    await save();
    expect(await screen.findByRole("button", { name: "Change Zucchini" })).toHaveFocus();
  });

  it("put a deleted purchase back under the food's new name, not as a second food", async () => {
    const api = await openFoods(undefined, {}, [buy(1), buy(2, { food: "Rice" })]);
    await userEvent.click(screen.getByRole("tab", { name: "Purchases" }));
    await userEvent.click(await screen.findByRole("button", { name: /^Delete Milk/ }));
    await screen.findByRole("button", { name: "Undo" });
    await userEvent.click(screen.getByRole("tab", { name: "Foods" }));
    await change("Milk");
    type("Name", "Doodh");
    await save();
    await screen.findByText("Doodh");
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(calls(api, "POST", "/api/data/restore")[0].body).toEqual({ kind: "purchases", rows: [buy(1, { food: "Doodh" })] }));
  });

  it("stay on screen when a save finds that everything logged was deleted", async () => {
    await openFoods(undefined, { "DELETE /api/checks/9": noContent(), "GET /api/checks": json([]) }, [buy(1)]);
    await userEvent.click(screen.getByRole("tab", { name: "Purchases" }));
    await userEvent.click(await screen.findByRole("button", { name: /^Delete Milk/ }));
    await screen.findByRole("button", { name: "Undo" });
    await userEvent.click(screen.getByRole("tab", { name: "Foods" }));
    await change("Milk");
    type("Name", "Doodh");
    await save();
    expect(await screen.findByText("Doodh")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Foods" })).toBeInTheDocument();
  });
});

describe("files", () => {
  const FILE = "date,food,quantity\n2026-12-01,Rice,5\n";
  const preview = (over = {}) => ({ kind: "purchases", valid: 1, duplicates: 0, missing: 0, invalid: 0, unified: 0, sample: [{ date: "2026-12-01", food: "Rice", quantity: 5 }], added: null, skipped: null, ...over });
  const upload = async (text = FILE) => {
    await userEvent.click(await screen.findByRole("tab", { name: "Files" }));
    const input = screen.getByLabelText("CSV file") as HTMLInputElement;
    const file = new File([text], "rice.csv", { type: "text/csv" });
    Object.defineProperty(file, "text", { value: async () => text });
    await userEvent.upload(input, file);
  };

  it("offers both downloads as plain links the browser saves", async () => {
    open();
    render(<App />);
    await userEvent.click(await screen.findByRole("tab", { name: "Files" }));
    expect(screen.getByRole("link", { name: "Download purchases" })).toHaveAttribute("href", "/api/data/purchases.csv");
    expect(screen.getByRole("link", { name: "Download pantry checks" })).toHaveAttribute("href", "/api/data/checks.csv");
  });

  const withImport = (answer: (commit: boolean) => object, status = 200) => {
    const api: ReturnType<typeof open> = open(undefined, undefined, {
      "POST /api/data/import": () => json(answer((api.seen.at(-1)!.body as { commit: boolean }).commit), status),
    });
    return api;
  };
  const imports = (api: ReturnType<typeof open>) => calls(api, "POST", "/api/data/import").map((call) => call.body);

  it("shows what a file holds before anything is added, then adds it", async () => {
    const api = withImport((commit) => (commit ? preview({ added: 1, skipped: 0 }) : preview()));
    render(<App />);
    await upload();
    expect(await screen.findByText("Recognised as purchases: 1 valid row.")).toBeInTheDocument();
    expect(imports(api)).toEqual([{ csv: FILE, commit: false }]);
    await userEvent.click(screen.getByRole("button", { name: "Upload 1 row" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Added 1; skipped 0 already there.");
    expect(imports(api)).toEqual([{ csv: FILE, commit: false }, { csv: FILE, commit: true }]);
  });

  it("says what was left out of the file", async () => {
    withImport(() => preview({ valid: 2, duplicates: 1, missing: 2, invalid: 3 }));
    render(<App />);
    await upload();
    expect(await screen.findByText(/Left out: 1 repeated in the file, 2 missing a date or food, 3 with impossible numbers\./)).toBeInTheDocument();
  });

  it("does not offer to upload a file with no usable rows", async () => {
    withImport(() => preview({ valid: 0, sample: [] }));
    render(<App />);
    await upload();
    await screen.findByText("Recognised as purchases: 0 valid rows.");
    expect(screen.queryByRole("button", { name: /^Upload \d+ rows/ })).not.toBeInTheDocument();
  });

  it.each([["unrecognised_file", /Not recognised\./], ["unreadable_file", /could not be read as CSV/], ["too_many_rows", /too many rows/]])(
    "explains a refused file (%s) in words", async (code, words) => {
      withImport(() => ({ detail: code }), 422);
      render(<App />);
      await upload();
      expect(await screen.findByRole("alert")).toHaveTextContent(words);
    });

  it("asks again only after the file changes, so a double tap sends one upload", async () => {
    const api = withImport((commit) => (commit ? preview({ added: 1, skipped: 0 }) : preview()));
    render(<App />);
    await upload();
    const button = await screen.findByRole("button", { name: "Upload 1 row" });
    await userEvent.dblClick(button);
    await screen.findByRole("status");
    expect(imports(api).filter((body) => (body as { commit: boolean }).commit)).toHaveLength(1);
  });
});
