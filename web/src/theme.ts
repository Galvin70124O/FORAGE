// Dark is the default (DESIGN.md §1); light is a choice, saved per device.
export type Theme = "dark" | "light";
const KEY = "forage-theme";
const GROUND: Record<Theme, string> = { dark: "#1A1410", light: "#F6EFE2" }; // --bg, for the browser's own chrome

export function getTheme(): Theme {
  try {
    return window.localStorage.getItem(KEY) === "light" ? "light" : "dark";
  } catch {
    return "dark"; // storage blocked: the default still works
  }
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", GROUND[theme]);
}

export function setTheme(theme: Theme): void {
  try {
    window.localStorage.setItem(KEY, theme);
  } catch {
    /* not saved; applied for this visit */
  }
  applyTheme(theme);
}
