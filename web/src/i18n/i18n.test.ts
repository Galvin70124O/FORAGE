// @vitest-environment jsdom
// BUILD_PLAN 2.4: the app speaks English, Hindi and Tamil from the strings in src/i18n.py (exported to JSON).
import { describe, expect, it } from "vitest";
import en from "./en.json";
import hi from "./hi.json";
import ta from "./ta.json";
import { readFileSync } from "node:fs";
import { FONTS, getLang, hasChosenLang, LANGUAGES, setLang, startLang, t } from "./index";

// {s} is the English plural ending only (the same exception tests/test_kitchen.py makes)
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).filter((name) => name !== "s").sort();

describe("the three dictionaries", () => {
  it.each([["hi", hi], ["ta", ta]])("%s has every key English has, none blank, and the same {placeholders}", (_, dictionary) => {
    expect(Object.keys(dictionary).sort()).toEqual(Object.keys(en).sort());
    for (const [key, text] of Object.entries(dictionary)) {
      expect(text.trim(), key).not.toBe("");
      expect(placeholders(text), key).toEqual(placeholders((en as Record<string, string>)[key]));
    }
  });

  it("offers exactly English, Hindi and Tamil, each named in its own script", () => {
    expect(LANGUAGES).toEqual([{ code: "en", name: "English" }, { code: "hi", name: "हिन्दी" }, { code: "ta", name: "தமிழ்" }]);
  });
});

describe("t", () => {
  it("fills {placeholders} and leaves an unknown one as it is", () => {
    expect(t("waking_progress", { seconds: 4, max: 90 })).toBe("Trying for 4 s, for up to 90 s");
    expect(t("waking_progress", { seconds: 4 })).toBe("Trying for 4 s, for up to {max} s");
  });

  it("uses the singular <key>_one when n is 1 (the rule src/i18n.py translate follows)", () => {
    expect(t("to_buy_count", { n: 1 })).toBe("1 thing to buy this week.");
    expect(t("to_buy_count", { n: 3 })).toBe("3 things to buy this week.");
  });
});

describe("the chosen language", () => {
  it("starts in English with nothing chosen", () => {
    expect(getLang()).toBe("en");
    expect(hasChosenLang()).toBe(false);
  });

  it("switches the text, the page language and is remembered on this device", async () => {
    await setLang("ta");
    expect(t("tab_home")).toBe(ta.tab_home);
    expect(t("tab_home")).not.toBe(en.tab_home);
    expect(getLang()).toBe("ta");
    expect(document.documentElement.lang).toBe("ta");
    expect(window.localStorage.getItem("forage-lang")).toBe("ta");
    expect(hasChosenLang()).toBe(true);
  });

  it("goes back to English", async () => {
    await setLang("hi");
    expect(t("tab_home")).toBe(hi.tab_home);
    await setLang("en");
    expect(t("tab_home")).toBe(en.tab_home);
  });

  it("ignores a value nobody offered (a hand-edited or old storage entry)", async () => {
    window.localStorage.setItem("forage-lang", "klingon");
    expect(hasChosenLang()).toBe(false);
    await setLang("klingon" as never);
    expect(getLang()).toBe("en");
  });
});

describe("the fonts", () => {
  const files = (lang: string) => [...readFileSync(`src/fonts/${lang}.css`, "utf8").matchAll(/files\/([\w-]+)\.woff2/g)].map((match) => match[1]);

  it("bring only the chosen language's letters, on top of the Latin ones every language needs", () => {
    expect(Object.keys(FONTS)).toEqual(["hi", "ta"]); // English needs nothing more
    expect(files("en").filter((file) => !/-latin(-ext)?-/.test(file))).toEqual([]);
    expect(files("hi").filter((file) => !file.includes("-devanagari-"))).toEqual([]);
    expect(files("ta").filter((file) => !file.includes("-tamil-"))).toEqual([]);
    for (const lang of ["en", "hi", "ta"]) expect(files(lang).length, lang).toBeGreaterThan(0);
  });
});

describe("starting the app", () => {
  it("does not count the English it falls back to as a choice (a new device must still take the saved language)", async () => {
    await startLang();
    expect(getLang()).toBe("en");
    expect(hasChosenLang()).toBe(false);
  });

  it("opens in the language this device was given", async () => {
    window.localStorage.setItem("forage-lang", "ta");
    await startLang();
    expect(t("tab_home")).toBe(ta.tab_home);
    expect(document.documentElement.lang).toBe("ta");
  });
});
