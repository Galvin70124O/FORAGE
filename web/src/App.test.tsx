// @vitest-environment jsdom
// The app frame: who sees what, navigation, the More sheet, and the "Waking up" state (BUILD_PLAN 2.2).
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import hi from "./i18n/hi.json";
import ta from "./i18n/ta.json";
import { setLang } from "./i18n";
import { ANA, html, json, mockApi, noContent } from "./test/mockApi";
import { setMedia } from "./test/setup";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("who sees what", () => {
  it("shows the sign-in screen to someone signed out", async () => {
    mockApi({ "GET /api/me": json({ detail: "not_signed_in" }, 401) });
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: "Know what to use before it goes off" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in with Google" })).toHaveAttribute("href", "/api/auth/login");
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("shows a sample shelf on the sign-in screen, labelled as a sample, with nothing on it to tap", async () => {
    mockApi({ "GET /api/me": json({ detail: "not_signed_in" }, 401) });
    render(<App />);
    const sample = await screen.findByRole("region", { name: "A sample shelf, not real data" });
    expect(within(sample).getAllByRole("listitem").length).toBeGreaterThan(5);
    expect(within(sample).getByText("Use today")).toBeInTheDocument();
    expect(within(sample).queryByRole("link")).not.toBeInTheDocument();
    expect(within(sample).queryByRole("button")).not.toBeInTheDocument();
  });

  it.each([
    ["not_allowed", "This account is not on the list"],
    ["unverified", "Google has not verified this email"],
    ["failed", "Sign-in did not finish"],
  ])("explains a refused sign-in (?signin=%s)", async (problem, title) => {
    window.history.replaceState({}, "", `/?signin=${problem}`);
    mockApi({ "GET /api/me": json({ detail: "not_signed_in" }, 401) });
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: title })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Try another account" })).toHaveAttribute("href", "/api/auth/login");
  });

  it("ignores an unknown ?signin= value", async () => {
    window.history.replaceState({}, "", "/?signin=whatever");
    mockApi({ "GET /api/me": json({ detail: "not_signed_in" }, 401) });
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: "Know what to use before it goes off" })).toBeInTheDocument();
  });

  it("shows the app to someone signed in", async () => {
    mockApi({ "GET /api/me": json(ANA) });
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: "Home" })).toBeInTheDocument();
  });
});

describe("navigation", () => {
  beforeEach(() => mockApi({ "GET /api/me": json(ANA) }));

  it("puts five destinations in a bottom tab bar on a phone, Home current", async () => {
    render(<App />);
    const bar = await screen.findByRole("navigation", { name: "Main" });
    const labels = [...bar.querySelectorAll("a, button")].map((item) => item.textContent);
    expect(labels).toEqual(["Home", "I bought", "Pantry", "Shopping", "More"]);
    expect(within(bar).getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
    expect(document.querySelector(".rail")).toBeNull();
  });

  it("puts the same five in a bar along the top, beside the FORAGE mark, on a laptop", async () => {
    setMedia(true);
    render(<App />);
    const bar = await screen.findByRole("navigation", { name: "Main" });
    expect(within(screen.getByRole("banner")).getByText("FORAGE")).toBeInTheDocument();
    expect(screen.getByRole("banner")).toContainElement(bar);
    expect(bar.querySelectorAll("a, button")).toHaveLength(5);
    expect(document.querySelector(".tabbar")).toBeNull();
  });

  it("moves to a screen and marks it current; the browser's back button comes back", async () => {
    const user = userEvent.setup();
    render(<App />);
    const bar = await screen.findByRole("navigation", { name: "Main" });
    await user.click(within(bar).getByRole("link", { name: "Pantry" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Pantry check" })).toBeInTheDocument();
    expect(within(bar).getByRole("link", { name: "Pantry" })).toHaveAttribute("aria-current", "page");
    expect(within(bar).getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current");
    act(() => window.history.back());
    expect(await screen.findByRole("heading", { level: 1, name: "Home" })).toBeInTheDocument();
  });

  it("loads a deep link straight into its screen", async () => {
    window.history.replaceState({}, "", "/shopping");
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: "Shopping list" })).toBeInTheDocument();
  });

  it("says so for an address with nothing on it", async () => {
    window.history.replaceState({}, "", "/nowhere");
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: "Page not found" })).toBeInTheDocument();
  });
});

describe("the More sheet", () => {
  it("links to Privacy and Terms, in a new tab", async () => {
    mockApi({ "GET /api/me": json(ANA) });
    render(<App />);
    await userEvent.setup().click(await screen.findByRole("button", { name: "More" }));
    for (const [name, page] of [["Privacy", "privacy"], ["Terms", "terms"]]) {
      const link = screen.getByRole("link", { name });
      expect(link).toHaveAttribute("href", `https://forage-pantry.streamlit.app/${page}`);
      expect(link).toHaveAttribute("target", "_blank");
    }
  });

  it("opens, takes focus, closes on Escape and gives focus back", async () => {
    mockApi({ "GET /api/me": json(ANA) });
    const user = userEvent.setup();
    render(<App />);
    const more = await screen.findByRole("button", { name: "More" });
    await user.click(more);
    const dialog = screen.getByRole("dialog", { name: "More" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(within(dialog).getByRole("link", { name: "My data" })).toHaveFocus();
    expect(within(dialog).getByText("Signed in as ana@example.invalid")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(more).toHaveFocus();
  });

  it("opens the Insights app in a new tab, labelled as such", async () => {
    mockApi({ "GET /api/me": json(ANA) });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "More" }));
    const link = screen.getByRole("link", { name: /Project insights/ });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
    expect(link).toHaveTextContent("Opens the Insights app in a new tab");
  });

  it("starts light, switches to the dark theme and remembers the choice", async () => {
    mockApi({ "GET /api/me": json(ANA) });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "More" }));
    await user.click(screen.getByRole("button", { name: "Switch to the dark theme" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(window.localStorage.getItem("forage-theme")).toBe("dark");
    expect(screen.getByRole("button", { name: "Switch to the light theme" })).toBeInTheDocument();
  });

  it("signs out with the X-Forage header and returns to the sign-in screen", async () => {
    const api = mockApi({ "GET /api/me": json(ANA), "POST /api/auth/logout": noContent() });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "More" }));
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Know what to use before it goes off" })).toBeInTheDocument();
    expect(api.seen.some((call) => call.method === "POST" && call.path === "/api/auth/logout")).toBe(true);
    const init = vi.mocked(fetch).mock.calls.find(([path]) => path === "/api/auth/logout")?.[1];
    expect((init?.headers as Record<string, string>)["X-Forage"]).toBe("1");
  });
});

describe("waking up", () => {
  it("shows 'Waking up the kitchen…' after 3 s of Render's own HTML page, then the app when the API answers", async () => {
    vi.useFakeTimers();
    let awake = false;
    mockApi({ "GET /api/me": () => (awake ? json(ANA) : html(200)) });
    render(<App />);
    await act(async () => { await vi.advanceTimersByTimeAsync(2500); });
    expect(screen.queryByText("Waking up the kitchen…")).not.toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    expect(screen.getByText("Waking up the kitchen…")).toBeInTheDocument();
    expect(screen.getByText(/Trying for \d+ s, for up to 90 s/)).toBeInTheDocument();
    awake = true;
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(screen.getByRole("heading", { level: 1, name: "Home" })).toBeInTheDocument();
    expect(screen.queryByText("Waking up the kitchen…")).not.toBeInTheDocument();
  });

  it("shows 'Still asleep' with a button after 90 s, and Try again starts over", async () => {
    vi.useFakeTimers();
    let awake = false;
    mockApi({ "GET /api/me": () => (awake ? json(ANA) : html(503)) });
    render(<App />);
    await act(async () => { await vi.advanceTimersByTimeAsync(91_000); });
    expect(screen.getByText("Still asleep")).toBeInTheDocument();
    awake = true;
    await act(async () => { screen.getByRole("button", { name: "Try again" }).click(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    expect(screen.getByRole("heading", { level: 1, name: "Home" })).toBeInTheDocument();
  });

  it("sends a 504 to an error with Retry at once, without waking up", async () => {
    vi.useFakeTimers();
    let answer = () => new Response("", { status: 504 });
    mockApi({ "GET /api/me": () => answer() });
    render(<App />);
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(screen.getByText("This did not load")).toBeInTheDocument();
    expect(screen.getByText("The server took too long to answer.")).toBeInTheDocument();
    expect(screen.queryByText("Waking up the kitchen…")).not.toBeInTheDocument();
    answer = () => json(ANA);
    await act(async () => { screen.getByRole("button", { name: "Retry" }).click(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(screen.getByRole("heading", { level: 1, name: "Home" })).toBeInTheDocument();
  });

  it("treats a failed connection as waking up", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    render(<App />);
    await act(async () => { await vi.advanceTimersByTimeAsync(3100); });
    expect(screen.getByText("Waking up the kitchen…")).toBeInTheDocument();
  });
});

describe("offline", () => {
  it("says 'No connection' (not 'Waking up'), and comes back by itself when the connection does", async () => {
    let connected = false;
    vi.stubGlobal("navigator", { onLine: false });
    mockApi({ "GET /api/me": () => { if (!connected) throw new TypeError("Failed to fetch"); return json(ANA); } });
    render(<App />);
    expect(await screen.findByText("No connection")).toBeInTheDocument();
    expect(screen.getByText(/needs a connection/)).toBeInTheDocument();
    expect(screen.queryByText("Waking up the kitchen…")).not.toBeInTheDocument();
    connected = true;
    vi.stubGlobal("navigator", { onLine: true });
    await act(async () => { window.dispatchEvent(new Event("online")); });
    expect(await screen.findByRole("heading", { level: 1, name: "Home" })).toBeInTheDocument();
  });
});

describe("a connection that comes back before the app is listening for it", () => {
  it("is noticed all the same", async () => {
    let asked = 0;
    vi.stubGlobal("navigator", { get onLine() { return asked++ > 0; } }); // gone when the request fails, back a moment later
    let first = true;
    mockApi({ "GET /api/me": () => { if (first) { first = false; throw new TypeError("Failed to fetch"); } return json(ANA); } });
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: "Home" })).toBeInTheDocument();
  });
});

describe("language (BUILD_PLAN 2.4)", () => {
  const withApi = (extra = {}) =>
    mockApi({ "GET /api/me": json(ANA), "GET /api/settings": json({ lang: "ta" }), "PUT /api/settings/lang": noContent(), ...extra });

  it("takes the saved language on a device that has not chosen one yet", async () => {
    withApi();
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: ta.title_home })).toBeInTheDocument();
    expect(window.localStorage.getItem("forage-lang")).toBe("ta");
  });

  it("keeps this device's own choice and never asks the server", async () => {
    const { seen } = withApi();
    await setLang("hi");
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: hi.title_home })).toBeInTheDocument();
    expect(seen.some((call) => call.path === "/api/settings")).toBe(false);
  });

  it("is chosen in More: the words change at once and the choice is saved with PUT", async () => {
    const { seen } = withApi({ "GET /api/settings": json({ lang: "en" }) });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "More" }));
    const dialog = screen.getByRole("dialog", { name: "More" });
    const choices = within(dialog).getAllByRole("button", { pressed: false });
    expect(within(dialog).getByRole("button", { name: "English", pressed: true })).toBeInTheDocument();
    expect(choices.map((choice) => choice.textContent)).toEqual(expect.arrayContaining(["हिन्दी", "தமிழ்"]));
    await user.click(within(dialog).getByRole("button", { name: "தமிழ்" }));
    expect(await screen.findByRole("dialog", { name: ta.more_title })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: ta.title_home })).toBeInTheDocument();
    expect(seen).toContainEqual({ method: "PUT", path: "/api/settings/lang", body: { lang: "ta" } });
    expect(document.documentElement.lang).toBe("ta");
  });

  it("still changes the words when the server cannot save the choice", async () => {
    withApi({ "GET /api/settings": json({ lang: "en" }), "PUT /api/settings/lang": json({ detail: "server_error" }, 500) });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "More" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "हिन्दी" }));
    expect(await screen.findByRole("heading", { level: 1, name: hi.title_home })).toBeInTheDocument();
    await vi.waitFor(() => expect(warn).toHaveBeenCalled()); // not silent: the failure is logged
    warn.mockRestore();
  });

  it("shows the sign-in screen in the device's language too", async () => {
    mockApi({ "GET /api/me": json({ detail: "not_signed_in" }, 401) });
    await setLang("ta");
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: ta.signin_promise })).toBeInTheDocument();
  });
});
