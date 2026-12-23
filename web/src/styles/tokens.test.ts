// The colour tokens in tokens.css (DESIGN.md §2) must reach WCAG AA in both themes: text 4.5:1; control outlines, ticks
// and focus rings 3:1.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");
const TEXT = 4.5;
const UI = 3;

type Theme = Record<string, string>;

/** Colours declared in the first rule whose selector contains `selector`. */
function declared(selector: string): Theme {
  const rule = css.split("}").find((block) => block.split("{")[0].includes(selector));
  if (!rule) throw new Error(`no rule for ${selector} in tokens.css`);
  const found: Theme = {};
  for (const [, name, value] of rule.matchAll(/--([a-z-]+):\s*(#[0-9A-Fa-f]{6})\s*;/g)) found[name] = value;
  return found;
}

const themes: Record<string, Theme> = { light: declared(":root"), dark: declared('[data-theme="dark"]') };

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

const GROUNDS = ["bg", "wash", "wash-strong", "urgent-wash"];

// [foreground, background(s), minimum, where it is used]
const PAIRS: [string, string[], number, string][] = [
  ["ink", GROUNDS, TEXT, "running text"],
  ["muted", GROUNDS, TEXT, "amounts and secondary text"],
  ["green-text", ["bg", "wash", "wash-strong"], TEXT, "links and the current page"],
  ["on-green", ["green"], TEXT, "primary button label"],
  ["urgent", ["bg", "wash", "urgent-wash"], TEXT, "past-its-date words"],
  ["on-urgent", ["urgent"], TEXT, "red tag and delete button label"],
  ["bg", ["ink"], TEXT, "the Undo bar and a tick"],
  ["control", ["bg", "wash"], UI, "field outlines and empty ticks"],
  ["green", ["bg", "wash", "urgent-wash", "track"], UI, "how much is left, on a level bar"],
  ["focus", GROUNDS, UI, "focus ring"],
];

describe.each(Object.keys(themes))("%s theme", (name) => {
  const theme = themes[name];

  it("sets every colour the other theme sets", () => {
    expect(Object.keys(theme).sort()).toEqual(Object.keys(themes.light).sort());
  });

  for (const [fg, backgrounds, minimum, where] of PAIRS) {
    for (const bg of backgrounds) {
      it(`${where}: ${fg} on ${bg} is at least ${minimum}:1`, () => {
        expect(contrast(theme[fg], theme[bg])).toBeGreaterThanOrEqual(minimum);
      });
    }
  }
});
