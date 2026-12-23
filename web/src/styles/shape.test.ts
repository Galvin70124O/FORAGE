// The kitchen shelf's rules that a stray line of CSS could break (DESIGN.md §2, §4, §6). Read from the CSS itself.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sheet = (name: string) => readFileSync(new URL(`./${name}.css`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const tokens = sheet("tokens");
const styles = ["base", "controls", "shelf", "screens"].map(sheet).join("\n");

/** Every declaration block whose selector list names `selector` exactly, joined. */
function rule(selector: string): string {
  const blocks = [...styles.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, selectors]) => selectors.split(",").some((one) => one.trim() === selector)).map(([, , body]) => body);
  if (blocks.length === 0) throw new Error(`no rule for ${selector}`);
  return blocks.join(";");
}

describe("corners", () => {
  it("come from the five shared tokens", () => {
    for (const [name, size] of [["button", 24], ["panel", 24], ["tile", 18], ["control", 16], ["small", 8]]) {
      expect(tokens).toMatch(new RegExp(`--radius-${name}:\\s*${size}px`));
    }
    const corners = [...styles.replace(/\.tag \{[^}]*\}/, "").matchAll(/border-radius:\s*([^;}]+)/g)].map((match) => match[1].trim()); // .tag is cut like a price tag
    expect(corners.filter((corner) => !/^(var\(--radius-(button|panel|tile|control|small)\)|50%|0| )+$/.test(corner))).toEqual([]);
  });

  it.each([[".button", "button"], [".choice", "control"], [".notice", "control"], [".tile", "tile"], [".state", "panel"], [".card", "panel"]])(
    "%s uses the %s radius", (selector, radius) => {
      expect(rule(selector)).toContain(`border-radius: var(--radius-${radius})`);
    });
});

describe("colour", () => {
  it("comes from the tokens, never a colour written into a rule", () => {
    expect(styles.match(/#[0-9a-f]{3,8}\b|rgba?\(/gi)).toBeNull();
  });

  it("shows what is used up as a pale tint of the food's own colour: no grey, nothing see-through", () => {
    expect(rule(".pic__used")).toContain("filter: var(--used)");
    const tints = [...tokens.matchAll(/--used:\s*([^;]+)/g)].map((match) => match[1]);
    expect(tints).toHaveLength(2); // one for each theme
    for (const tint of tints) expect(tint).toMatch(/^saturate\(1\.\d\)(?!.*(grayscale|opacity))/);
  });
});

describe("controls", () => {
  it("draw a line only round a field you type in: choices, tiles, cards and quiet buttons are washes", () => {
    for (const selector of [".choice", ".tile", ".card", ".state", ".button--secondary", ".bill__row"]) expect(rule(selector)).not.toMatch(/(^|[\s;])border(-(?!radius)\w+)?:/);
  });

  it("all have a pressed state", () => {
    expect(styles).toMatch(/\.button:active:not\(:disabled\), \.tile:active, \.choice:active, \.stop:active, \.scan:active \{ transform: scale\(\.97\)/);
    expect(styles).toMatch(/\.nav__item:active \.nav__icon \{[^}]*background/);
  });

  it("keep hover styles for devices that can hover, so a tap never leaves one behind", () => {
    const outside = styles.replace(/@media \(hover: hover\) and \(pointer: fine\) \{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
    expect(outside).not.toContain(":hover");
  });
});

describe("motion", () => {
  it("names what moves (never `all`) and stops for people who ask for less", () => {
    expect(styles).not.toMatch(/transition:\s*all/);
    expect(styles).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
  });
});
