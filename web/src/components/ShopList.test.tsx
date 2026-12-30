// @vitest-environment jsdom
// Your own shopping items (salt, soap): added, ticked, removed and shared in the same list, on Shopping and beside I
// bought, where the list is loaded again while it is on screen.
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { navigate } from "../router";
import { ANA, json, mockApi, type Answer, type Routes } from "../test/mockApi";
import { setMedia } from "../test/setup";

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); setMedia(false); });

interface Item { food: string; category: string | null }
const own = (...foods: string[]): Item[] => foods.map((food) => ({ food, category: null }));
const LIST = {
  empty: false, shown: true, reliable: true, weeks_to_go: null, enough: [],
  items: [{ food: "Bread", amount: "1 loaf", category: "Bakery" }, { food: "Milk", amount: "2 litres", category: "Dairy" }],
};
const NOT_YET = { ...LIST, shown: false, items: [] };
const EMPTY = { ...NOT_YET, empty: true };
const PANTRY = { empty: false, foods: [] };
const ITEMS = "/api/shopping/items";

/** Shopping over an account that has `saved`: adding and removing change it and answer with all of it, as the API does. */
function shopping(saved: Item[], list: object = LIST, routes: Routes = {}) {
  window.history.replaceState({}, "", "/shopping");
  const account = { own: saved };
  const body = () => api.seen.at(-1)!.body as { food: string; foods: string[] };
  const api = mockApi({
    "GET /api/me": json(ANA),
    "GET /api/shopping/all": () => json({ shopping: { ...list, own: account.own }, pantry: PANTRY }),
    [`POST ${ITEMS}`]: () => { account.own = [...account.own, ...own(body().food)]; return json(account); },
    [`DELETE ${ITEMS}`]: () => { account.own = account.own.filter((item) => !body().foods.includes(item.food)); return json(account); },
    ...routes,
  });
  return { ...api, account };
}
const sent = (api: { seen: { method: string; path: string; body: unknown }[] }) => api.seen.filter((call) => call.path === ITEMS).map((call) => [call.method, call.body]);
const rows = () => screen.queryAllByRole("checkbox").map((box) => box.closest("li")?.textContent);
const field = () => screen.findByLabelText("Add something else");
const box = (name: string) => screen.getByRole("checkbox", { name: new RegExp(`^${name}`) });
const whatsapp = () => decodeURIComponent(screen.getByRole("link", { name: "Send on WhatsApp" }).getAttribute("href")!.split("text=")[1]);
/** An answer that waits until the test lets it go. */
function held(answer: () => Response) {
  let release = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  return { reply: (() => gate.then(answer)) as Answer, release: () => act(async () => { release(); await gate; }) };
}

describe("own items in the list", () => {
  it("stand after the worked-out ones, without an amount, each with a remove control", async () => {
    shopping(own("Salt", "Soap"));
    render(<App />);
    await screen.findByRole("list", { name: "Shopping list" });
    expect(rows()).toEqual(["Bread1 loaf", "Milk2 litres", "Salt", "Soap"]);
    expect(screen.getAllByRole("button", { name: /^Remove/ }).map((button) => button.getAttribute("aria-label"))).toEqual(["Remove Salt", "Remove Soap"]);
    expect(screen.getByText("0 of 4 in the basket")).toBeInTheDocument();
  });

  it("are in the shared text without a colon or an amount", async () => {
    shopping(own("Salt"));
    render(<App />);
    await field();
    expect(whatsapp()).toBe("Shopping list (FORAGE)\n- Bread: 1 loaf\n- Milk: 2 litres\n- Salt");
  });

  it("are missing from an older API's answer, and the list still shows", async () => {
    shopping([], LIST, { "GET /api/shopping/all": json({ shopping: LIST, pantry: PANTRY }) });
    render(<App />);
    await field();
    expect(rows()).toHaveLength(2);
  });

  it("tick, sink and count like any other, with the keyboard kept on them", async () => {
    shopping(own("Salt", "Soap"));
    const user = userEvent.setup();
    render(<App />);
    await field();
    await user.click(box("Salt"));
    expect(rows()).toEqual(["Bread1 loaf", "Milk2 litres", "Soap", "Salt"]);
    expect(screen.getByText("1 of 4 in the basket")).toBeInTheDocument();
    expect(box("Salt")).toHaveFocus();
  });

  it("are shown when nothing else needs buying, and nobody is told there is nothing to buy", async () => {
    shopping(own("Salt"), { ...LIST, items: [] });
    render(<App />);
    await field();
    expect(rows()).toEqual(["Salt"]);
    expect(screen.queryByText("Nothing to buy this week.")).not.toBeInTheDocument();
  });
});

describe("before there is a worked-out list", () => {
  it.each([["a new account", EMPTY, "Start by logging what you buy"], ["no pantry check yet", NOT_YET, "Your shopping list appears after your first pantry check."]])(
    "%s: today's explanation, the own items, the field and sharing stand together", async (_, list, says) => {
      for (const wide of [false, true]) {
        setMedia(wide);
        shopping(own("Salt"), list);
        const { unmount } = render(<App />);
        await field();
        expect(screen.getAllByText(says)).toHaveLength(1);
        expect(screen.getAllByRole("heading", { level: 1 }).map((heading) => heading.textContent)).toEqual(["Shopping list"]);
        expect(rows()).toEqual(["Salt"]);
        expect(whatsapp()).toBe("Shopping list (FORAGE)\n- Salt");
        expect(screen.queryByText("Nothing to buy this week.")).not.toBeInTheDocument();
        unmount();
      }
    });

  it("takes a first item on an empty account and keeps the keyboard in the field", async () => {
    const api = shopping([], EMPTY);
    const user = userEvent.setup();
    render(<App />);
    expect(screen.queryByRole("link", { name: "Send on WhatsApp" })).not.toBeInTheDocument();
    await user.type(await field(), "Salt{Enter}");
    await waitFor(() => expect(rows()).toEqual(["Salt"]));
    expect(await field()).toHaveValue("");
    expect(await field()).toHaveFocus();
    expect(sent(api)).toEqual([["POST", { food: "Salt" }]]);
  });
});

describe("adding", () => {
  it("sends the name on one line, with the Add button too, and gives the field back", async () => {
    const api = shopping([]);
    const user = userEvent.setup();
    render(<App />);
    expect(await field()).toHaveAttribute("maxLength", "60");
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
    await user.type(await field(), "  Dish   soap ");
    await user.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(rows()).toContain("Dish soap"));
    expect(sent(api)).toEqual([["POST", { food: "Dish soap" }]]);
    expect(await field()).toHaveValue("");
    expect(await field()).toHaveFocus();
  });

  it.each([["  sALT ", "Salt is already on your list."], ["milk", "Milk is already on your list."]])("sends nothing for %j, which is there", async (typed, says) => {
    const api = shopping(own("Salt"));
    const user = userEvent.setup();
    render(<App />);
    await user.type(await field(), `${typed}{Enter}`);
    expect(await screen.findByRole("alert")).toHaveTextContent(says);
    expect(sent(api)).toEqual([]);
    expect(await field()).toHaveValue(typed);
    await user.type(await field(), "s"); // a new name: the message was about the old one
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("says the list is full, and keeps what was typed when a request fails", async () => {
    const api = shopping(own("Salt"), LIST, { [`POST ${ITEMS}`]: json({ detail: "shop_full" }, 409) });
    const user = userEvent.setup();
    render(<App />);
    await user.type(await field(), "Matches{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("You have 50 items of your own, the most a list can hold. Remove one first.");
    expect(await field()).toHaveValue("Matches");
    api.routes[`POST ${ITEMS}`] = json({ detail: "server_error" }, 500);
    await user.type(await field(), "{Enter}");
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("The request did not go through."));
    expect(await field()).toHaveValue("Matches");
    expect(rows()).not.toContain("Matches");
  });

  it("keeps what is typed while the first name is still travelling", async () => {
    const add = held(() => json({ own: own("Salt") }));
    shopping([], LIST, { [`POST ${ITEMS}`]: add.reply });
    const user = userEvent.setup();
    render(<App />);
    await user.type(await field(), "Salt{Enter}");
    await user.clear(await field());
    await user.type(await field(), "Soap");
    await add.release();
    await waitFor(() => expect(rows()).toContain("Salt"));
    expect(await field()).toHaveValue("Soap");
  });

  it("keeps a half-typed name when a tablet is turned, both ways, and forgets it once it is added", async () => {
    shopping([]);
    const user = userEvent.setup();
    render(<App />);
    await user.type(await field(), "Dish soap");
    for (const wide of [true, false]) {
      act(() => setMedia(wide));
      expect(await field()).toHaveValue("Dish soap");
    }
    await user.type(await field(), "{Enter}");
    await waitFor(() => expect(rows()).toContain("Dish soap"));
    act(() => setMedia(true));
    expect(await field()).toHaveValue("");
    expect(rows()).toContain("Dish soap");
  });

  it("leaves nothing behind when the account is reset right after", async () => {
    const api = shopping([], EMPTY, { "POST /api/account/reset": () => { api.account.own = []; return json({ purchases: 0, checks: 0, foods: 0 }); } });
    const user = userEvent.setup();
    render(<App />);
    await user.type(await field(), "Salt{Enter}");
    await waitFor(() => expect(rows()).toEqual(["Salt"]));
    await user.type(await field(), "So");
    act(() => navigate("/account"));
    await user.type(await screen.findByLabelText(/Type reset/), "reset");
    await user.click(screen.getByRole("button", { name: "Reset my account" }));
    await screen.findByRole("link", { name: "Go to Home" });
    act(() => navigate("/shopping"));
    expect(await field()).toHaveValue("");
    expect(rows()).toEqual([]);
  });

  it("shows what another device added, but nothing that is on the worked-out list too", async () => {
    shopping([], LIST, { [`POST ${ITEMS}`]: json({ own: own("milk", "Soap", "Salt") }) });
    const user = userEvent.setup();
    render(<App />);
    await user.type(await field(), "Salt{Enter}");
    await waitFor(() => expect(rows()).toEqual(["Bread1 loaf", "Milk2 litres", "Soap", "Salt"]));
  });

  it("brings back a worked-out food that was cleared today, instead of saying it is on a list where nobody can see it", async () => {
    const api = shopping([]);
    const user = userEvent.setup();
    render(<App />);
    await field();
    await user.click(box("Milk"));
    await user.click(screen.getByRole("button", { name: "Clear ticked items (1)" }));
    expect(rows()).toEqual(["Bread1 loaf"]);
    await user.type(await field(), "milk{Enter}");
    expect(rows()).toEqual(["Bread1 loaf", "Milk2 litres"]);
    expect(box("Milk")).not.toBeChecked();
    expect(await field()).toHaveValue("");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(sent(api)).toEqual([]);
  });

  it("shows an own item whose name was cleared from the worked-out list earlier today", async () => {
    const api = shopping([]);
    const user = userEvent.setup();
    const { unmount } = render(<App />);
    await field();
    await user.click(box("Milk"));
    await user.click(screen.getByRole("button", { name: "Clear ticked items (1)" }));
    unmount();
    api.routes["GET /api/shopping/all"] = json({ shopping: { ...LIST, items: [LIST.items[0]], own: own("Milk") }, pantry: PANTRY }); // added on another device
    render(<App />);
    await field();
    expect(rows()).toEqual(["Bread1 loaf", "Milk"]);
  });
});

describe("removing", () => {
  it("takes the item off the account and puts the keyboard on the row that took its place", async () => {
    const api = shopping(own("Salt", "Soap"));
    const user = userEvent.setup();
    render(<App />);
    await field();
    screen.getByRole("button", { name: "Remove Salt" }).focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(rows()).toEqual(["Bread1 loaf", "Milk2 litres", "Soap"]));
    expect(box("Soap")).toHaveFocus();
    expect(sent(api)).toEqual([["DELETE", { foods: ["Salt"] }]]);
    await user.click(screen.getByRole("button", { name: "Remove Soap" }));
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(box("Milk")).toHaveFocus();
  });

  it("leaves the keyboard on the heading when the last row goes", async () => {
    shopping(own("Salt"), EMPTY);
    const user = userEvent.setup();
    render(<App />);
    await field();
    await user.click(screen.getByRole("button", { name: "Remove Salt" }));
    await waitFor(() => expect(rows()).toEqual([]));
    expect(screen.getByRole("heading", { name: "Shopping list" })).toHaveFocus();
  });

  it("forgets the tick, so the item starts again unticked and visible", async () => {
    shopping(own("Salt"));
    const user = userEvent.setup();
    render(<App />);
    await field();
    await user.click(box("Salt"));
    await user.click(screen.getByRole("button", { name: "Remove Salt" }));
    await waitFor(() => expect(rows()).toHaveLength(2));
    await user.type(await field(), "Salt{Enter}");
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(box("Salt")).not.toBeChecked();
  });

  it("keeps the item, its tick and the keyboard when it does not go through, and says why", async () => {
    shopping(own("Salt"), LIST, { [`DELETE ${ITEMS}`]: json({ detail: "server_error" }, 500) });
    const user = userEvent.setup();
    render(<App />);
    await field();
    await user.click(box("Salt"));
    await user.click(screen.getByRole("button", { name: "Remove Salt" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The request did not go through.");
    expect(box("Salt")).toBeChecked();
    expect(screen.getByRole("button", { name: "Remove Salt" })).toHaveFocus();
  });

  it("does not undo a tick made while the request was travelling", async () => {
    const remove = held(() => json({ own: [] }));
    shopping(own("Salt"), LIST, { [`DELETE ${ITEMS}`]: remove.reply });
    const user = userEvent.setup();
    render(<App />);
    await field();
    await user.click(screen.getByRole("button", { name: "Remove Salt" }));
    await user.click(box("Bread"));
    await remove.release();
    await waitFor(() => expect(rows()).toEqual(["Milk2 litres", "Bread1 loaf"]));
    expect(box("Bread")).toBeChecked();
  });
});

describe("clearing ticked items", () => {
  const tickAndClear = async (user: ReturnType<typeof userEvent.setup>) => {
    await field();
    for (const name of ["Milk", "Salt", "Soap"]) await user.click(box(name));
    await user.click(screen.getByRole("button", { name: "Clear ticked items (3)" }));
  };

  it("hides the worked-out ones and removes the own ones from the account in one request", async () => {
    const api = shopping(own("Salt", "Soap", "Matches"));
    const user = userEvent.setup();
    render(<App />);
    await tickAndClear(user);
    await waitFor(() => expect(rows()).toEqual(["Bread1 loaf", "Matches"]));
    expect(sent(api)).toEqual([["DELETE", { foods: ["Salt", "Soap"] }]]);
    expect(box("Matches")).toHaveFocus(); // the button it came from is gone
  });

  it("asks the account for nothing when no own item is ticked", async () => {
    const api = shopping(own("Salt"));
    const user = userEvent.setup();
    render(<App />);
    await field();
    await user.click(box("Milk"));
    await user.click(screen.getByRole("button", { name: "Clear ticked items (1)" }));
    expect(rows()).toEqual(["Bread1 loaf", "Salt"]);
    expect(sent(api)).toEqual([]);
  });

  it("keeps the own ones, ticked, when their request fails, and says why", async () => {
    shopping(own("Salt", "Soap"), LIST, { [`DELETE ${ITEMS}`]: json({ detail: "server_error" }, 500) });
    const user = userEvent.setup();
    render(<App />);
    await tickAndClear(user);
    expect(await screen.findByRole("alert")).toHaveTextContent("The request did not go through.");
    expect(rows()).toEqual(["Bread1 loaf", "Salt", "Soap"]);
    expect(box("Salt")).toBeChecked();
  });
});

describe("beside I bought, where the list is loaded again", () => {
  const BOUGHT = { tiles: ["Milk"], names: [], repeat_last: { food: "Paneer", amount: "250 g" }, repeat_week: [], recent: [] };
  const MILK = { food: "Milk", known: true, unit: "L", category: "Dairy", shelf_life_days: 4, last_price: 60, default_value: 1, presets: [{ label: "1 litre", value: 1 }] };
  function bought(saved: Item[], routes: Routes = {}) {
    setMedia(true);
    const api = shopping(saved, LIST, {
      "GET /api/bought": json(BOUGHT), "GET /api/bought/food": json(MILK), "POST /api/bought/repeat": json({ added: 1 }),
      "GET /api/shopping": () => json({ ...LIST, own: api.account.own }), ...routes,
    });
    window.history.replaceState({}, "", "/bought");
    return api;
  }

  it("keeps what was added and removed while a food is picked and put back", async () => {
    bought(own("Salt", "Soap"));
    const user = userEvent.setup();
    render(<App />);
    await user.type(await field(), "Matches{Enter}");
    await waitFor(() => expect(rows()).toHaveLength(5));
    await user.click(screen.getByRole("button", { name: "Remove Salt" }));
    await waitFor(() => expect(rows()).toHaveLength(4));
    await user.click(screen.getByRole("button", { name: "Milk" }));
    await user.click(await screen.findByRole("button", { name: "Change food" }));
    expect(rows()).toEqual(["Bread1 loaf", "Milk2 litres", "Soap", "Matches"]);
  });

  it("shows what the new answer says, whatever was here before", async () => {
    const api = bought(own("Salt", "Soap"));
    const user = userEvent.setup();
    render(<App />);
    await user.type(await field(), "Tea{Enter}");
    await waitFor(() => expect(rows()).toHaveLength(5));
    api.account.own = own("Salt", "Tea", "Matches"); // another device took the soap off and added matches
    await user.click(screen.getByRole("button", { name: /^Repeat/ }));
    await waitFor(() => expect(rows()).toEqual(["Bread1 loaf", "Milk2 litres", "Salt", "Tea", "Matches"]));
  });

  it("does not lose what was added after that answer was already on its way", async () => {
    const api = bought(own("Salt"));
    const user = userEvent.setup();
    render(<App />);
    await field();
    const late = held(() => json({ ...LIST, items: [LIST.items[0]], own: own("Salt") })); // read before the new item
    api.routes["GET /api/shopping"] = late.reply;
    await user.click(screen.getByRole("button", { name: /^Repeat/ }));
    await waitFor(() => expect(api.seen.filter((call) => call.path.startsWith("/api/shopping?"))).toHaveLength(2));
    await user.type(await field(), "Soap{Enter}");
    await waitFor(() => expect(rows()).toHaveLength(4));
    await late.release();
    await waitFor(() => expect(rows()).toEqual(["Bread1 loaf", "Salt", "Soap"]));
  });

  it("believes a later change's answer that no longer has an item added here", async () => {
    const api = bought([]);
    const user = userEvent.setup();
    render(<App />);
    await user.type(await field(), "Soap{Enter}");
    await waitFor(() => expect(rows()).toHaveLength(3));
    api.account.own = []; // taken off on another device
    await user.type(await field(), "Tea{Enter}");
    await waitFor(() => expect(rows()).toEqual(["Bread1 loaf", "Milk2 litres", "Tea"]));
    await user.click(screen.getByRole("button", { name: /^Repeat/ }));
    await waitFor(() => expect(api.seen.filter((call) => call.path.startsWith("/api/shopping?"))).toHaveLength(2));
    await screen.findByText(/^Saved/);
    expect(rows()).toEqual(["Bread1 loaf", "Milk2 litres", "Tea"]);
  });

  it("keeps a half-typed name while a food is picked and put back", async () => {
    bought([]);
    const user = userEvent.setup();
    render(<App />);
    await user.type(await field(), "Dish so");
    await user.click(screen.getByRole("button", { name: "Milk" }));
    await user.click(await screen.findByRole("button", { name: "Change food" }));
    expect(await field()).toHaveValue("Dish so");
  });

  it("does not bring back what was removed after that answer was already on its way", async () => {
    const api = bought(own("Salt", "Soap"));
    const user = userEvent.setup();
    render(<App />);
    await field();
    const late = held(() => json({ ...LIST, own: own("Salt", "Soap", "Matches") })); // read before the removal
    api.routes["GET /api/shopping"] = late.reply;
    await user.click(screen.getByRole("button", { name: /^Repeat/ }));
    await waitFor(() => expect(api.seen.filter((call) => call.path.startsWith("/api/shopping?"))).toHaveLength(2));
    await user.click(screen.getByRole("button", { name: "Remove Salt" }));
    await waitFor(() => expect(rows()).toEqual(["Bread1 loaf", "Milk2 litres", "Soap"]));
    await late.release();
    await waitFor(() => expect(rows()).toEqual(["Bread1 loaf", "Milk2 litres", "Soap", "Matches"]));
  });

  it("applies a removal to a new answer that came first", async () => {
    const remove = held(() => json({ own: own("Soap") }));
    const api = bought(own("Salt", "Soap"), { [`DELETE ${ITEMS}`]: remove.reply });
    const user = userEvent.setup();
    render(<App />);
    await field();
    await user.click(screen.getByRole("button", { name: "Remove Salt" }));
    api.routes["GET /api/shopping"] = json({ ...LIST, items: [LIST.items[0]], own: own("Salt", "Soap") });
    await user.click(screen.getByRole("button", { name: /^Repeat/ }));
    await waitFor(() => expect(rows()).toEqual(["Bread1 loaf", "Salt", "Soap"]));
    await remove.release();
    await waitFor(() => expect(rows()).toEqual(["Bread1 loaf", "Soap"]));
  });
});

describe("beside Home on a laptop", () => {
  it("adds and removes there too, under a heading of its own level", async () => {
    setMedia(true);
    const home = { pantry: { empty: true, foods: [] }, figures: { empty: true, check_due_days: null, use_first: [], glance: null }, shopping: { ...EMPTY, own: own("Salt") } };
    shopping(own("Salt"), EMPTY, { "GET /api/home/all": json(home) });
    window.history.replaceState({}, "", "/");
    const user = userEvent.setup();
    render(<App />);
    await user.type(await field(), "Soap{Enter}");
    await waitFor(() => expect(rows()).toEqual(["Salt", "Soap"]));
    const side = screen.getByRole("complementary", { name: "Shopping list" });
    expect(within(side).getByRole("heading", { level: 2, name: "Shopping list" })).toBeInTheDocument();
    expect(within(side).getByText("Your shopping list appears after your first pantry check.")).toBeInTheDocument();
    await user.click(within(side).getByRole("button", { name: "Remove Salt" }));
    await waitFor(() => expect(rows()).toEqual(["Soap"]));
  });
});
