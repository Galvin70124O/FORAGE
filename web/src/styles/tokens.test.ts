// Port of tests/test_theme.py for the new front end: the colour tokens in tokens.css (DESIGN.md §2) must reach
// WCAG AA in both themes. Text pairs 4.5:1; control borders, focus rings and chart marks 3:1.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");
const TEXT = 4.5;
const UI = 3;

type Theme = Record<string, string>;

/** Custom properties declared in the first rule whose selector contains `selector`. */
function declared(selector: string): Theme {
  const rule = css.split("}").find((block) => block.split("{")[0].includes(selector));
  if (!rule) throw new Error(`no rule for ${selector} in tokens.css`);
  const found: Theme = {};
  for (const [, name, value] of rule.matchAll(/--([a-z-]+):\s*(#[0-9A-Fa-f]{6})\s*;/g)) found[name] = value;
  return found;
}

const themes: Record<string, Theme> = { dark: declared(":root"), light: declared('[data-theme="light"]') };

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

const GROUNDS = ["bg", "surface", "raised"];

// [foreground, background(s), minimum, where it is used]
const PAIRS: [string, string[], number, string][] = [
  ["text", GROUNDS, TEXT, "running text"],
  ["muted", GROUNDS, TEXT, "labels and secondary text"],
  ["saffron-text", GROUNDS, TEXT, "links, active tab label"],
  ["chili-text", GROUNDS, TEXT, "alert words on a surface"],
  ["sage", GROUNDS, TEXT, "OK text"],
  ["on-saffron", ["saffron"], TEXT, "primary button label"],
  ["on-chili", ["chili"], TEXT, "destructive button label"],
  ["control", GROUNDS, UI, "input and secondary button borders"],
  ["focus", GROUNDS, UI, "focus ring"],
  ["chart-main", GROUNDS, UI, "chart main series"],
  ["chart-neutral", ["surface"], UI, "past and comparison bars"],
];

// Pill inks: DESIGN.md names the ink on each tint ("--chili-text / #7E2414 ink", "--sage / #34431F ink").
const PILL_INK: Record<string, Record<string, string>> = {
  dark: { "chili-tint": "chili-text", "sage-tint": "sage" },
  light: { "chili-tint": "#7E2414", "sage-tint": "#34431F" },
};

describe.each(Object.keys(themes))("%s theme", (name) => {
  const theme = themes[name];

  it("declares every token DESIGN.md names", () => {
    for (const token of ["bg", "surface", "raised", "border", "control", "text", "muted", "saffron", "on-saffron",
      "saffron-text", "chili", "on-chili", "chili-text", "chili-tint", "sage", "sage-tint", "focus", "chart-main", "chart-neutral",
      "grid"]) {
      expect(theme[token], `--${token}`).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });

  for (const [fg, backgrounds, minimum, where] of PAIRS) {
    for (const bg of backgrounds) {
      it(`${where}: ${fg} on ${bg} is at least ${minimum}:1`, () => {
        expect(contrast(theme[fg], theme[bg])).toBeGreaterThanOrEqual(minimum);
      });
    }
  }

  for (const [tint, ink] of Object.entries(PILL_INK[name])) {
    it(`pill ink on ${tint} is at least ${TEXT}:1`, () => {
      expect(contrast(ink.startsWith("#") ? ink : theme[ink], theme[tint])).toBeGreaterThanOrEqual(TEXT);
    });
  }
});
