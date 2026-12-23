// Shared by every jsdom test: jest-dom matchers, cleanup, and a matchMedia that answers "phone" unless a test says otherwise.
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import { setLang } from "../i18n";

const watching = new Set<() => void>(); // what is on screen and asks setMedia() how wide it is

if (typeof window !== "undefined") {
  afterEach(async () => {
    cleanup();
    await setLang("en"); // the words are module state: every test starts in English
    window.localStorage.clear();
    window.history.replaceState({}, "", "/");
    delete document.documentElement.dataset.theme;
  });
  window.scrollTo = () => Promise.resolve(); // jsdom does not implement it; Chrome returns a Promise (see effects.test.tsx)
  setMedia(false);
}

/** Make `(min-width: 900px)` match (desktop) or not (phone). Inside act() it also turns the tablet: what is on screen follows. */
export function setMedia(wide: boolean): void {
  window.matchMedia = ((query: string) => ({
    matches: wide, media: query, onchange: null,
    addEventListener: (_: string, notify: () => void) => { watching.add(notify); },
    removeEventListener: (_: string, notify: () => void) => { watching.delete(notify); },
    addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  watching.forEach((notify) => notify());
}
