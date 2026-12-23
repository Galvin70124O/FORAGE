// The app's words: English, Hindi and Tamil from src/i18n.py (exported to JSON by scripts/export_i18n.py).
// English ships in the main file; Hindi and Tamil load only when chosen.
import { useSyncExternalStore } from "react";
import en from "./en.json";

export type Key = keyof typeof en;
export type Lang = "en" | "hi" | "ta";
type Dictionary = Record<string, string>;

export const LANGUAGES: { code: Lang; name: string }[] = [
  { code: "en", name: "English" }, { code: "hi", name: "हिन्दी" }, { code: "ta", name: "தமிழ்" },
]; // each in its own script, never translated
const STORAGE_KEY = "forage-lang";
const LOAD: Record<Lang, () => Promise<{ default: Dictionary }>> = {
  en: async () => ({ default: en }),
  hi: () => import("./hi.json"),
  ta: () => import("./ta.json"),
};
// Each script's own letters, asked for with its words. Nobody waits for them: the phone's own font shows until they land.
export const FONTS: Partial<Record<Lang, () => Promise<unknown>>> = {
  hi: () => import("../fonts/hi.css"),
  ta: () => import("../fonts/ta.css"),
};

let dictionary: Dictionary = en;
let lang: Lang = "en";
const listeners = new Set<() => void>();

const isLang = (value: unknown): value is Lang => LANGUAGES.some((language) => language.code === value);

/** The text for `key`, with {name} placeholders filled from `vars`; with n=1 the singular `<key>_one` if there is one. */
export function t(key: Key, vars: Record<string, string | number> = {}): string {
  const singular = `${key}_one`;
  const text = (vars.n === 1 && dictionary[singular]) || dictionary[key];
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole));
}

/** Is there a string for `key` (a key built from data, such as a category, may have none)? */
export const has = (key: string): key is Key => key in dictionary;

export const getLang = (): Lang => lang;

function stored(): Lang | null {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return isLang(value) ? value : null;
  } catch {
    return null; // storage blocked: English, and the choice lasts for this visit only
  }
}

/** Has this device been given a language (by its person, or from their saved choice)? */
export const hasChosenLang = (): boolean => stored() !== null;

/** Show the app in `next` without remembering it: what is on screen, not a choice. */
async function show(next: Lang): Promise<void> {
  FONTS[next]?.().catch((error: unknown) => console.warn("Fonts not loaded", error));
  dictionary = (await LOAD[next]()).default;
  lang = next;
  document.documentElement.lang = next;
  listeners.forEach((listener) => listener());
}

/** Show the app in `next` and remember it on this device as the person's choice. A language nobody offers is ignored. */
export async function setLang(next: Lang): Promise<void> {
  if (!isLang(next)) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    /* not remembered; applied for this visit */
  }
  await show(next);
}

/** Before the first render: this device's language (English if it has none yet, which is not a choice), so a Tamil
 *  reader never sees English flash first. */
export const startLang = (): Promise<void> => show(stored() ?? "en");

/** Re-render the caller when the language changes (the app root uses it, so every screen below follows). */
export function useLang(): Lang {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, getLang);
}
