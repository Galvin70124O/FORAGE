// Shared by every jsdom test: jest-dom matchers, cleanup, and a matchMedia that answers "phone" unless a test says otherwise.
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

if (typeof window !== "undefined") {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    window.history.replaceState({}, "", "/");
    delete document.documentElement.dataset.theme;
  });
  window.scrollTo = () => {}; // jsdom does not implement it
  setMedia(false);
}

/** Make `(min-width: 900px)` match (desktop) or not (phone). */
export function setMedia(wide: boolean): void {
  window.matchMedia = ((query: string) => ({
    matches: wide, media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}
