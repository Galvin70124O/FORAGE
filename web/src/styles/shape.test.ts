// The kitchen shelf's rules that a stray line of CSS could break (DESIGN.md §2, §4, §6). Read from the CSS itself.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sheet = (name: string) => readFileSync(new URL(`./${name}.css`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const tokens = sheet("tokens");
const styles = ["base", "controls", "shelf", "screens", "shopping", "foods", "bill"].map(sheet).join("\n");

/** Every declaration block whose selector list names `selector` exactly, joined. */
function rule(selector: string): string {
  const blocks = [...styles.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, selectors]) => selectors.split(",").some((one) => one.trim() === selector)).map(([, , body]) => body);
  if (blocks.length === 0) throw new Error(`no rule for ${selector}`);
  return blocks.join(";");
}

describe("corners", () => {
  it("come from the five shared tokens", () => {
    for (const [name, size] of [["button", 8], ["panel", 12], ["tile", 12], ["control", 8], ["small", 6]]) {
      expect(tokens).toMatch(new RegExp(`--radius-${name}:\\s*${size}px`));
    }
    const corners = [...styles.matchAll(/border-radius:\s*([^;}]+)/g)].map((match) => match[1].trim());
    expect(corners.filter((corner) => !/^(var\(--radius-(button|panel|tile|control|small)\)|50%|inherit|0| )+$/.test(corner))).toEqual([]);
  });

  it("are round on the shopping ticks only", () => {
    const round = [...styles.matchAll(/([^{}]+)\{[^{}]*border-radius:\s*50%/g)].map(([, selector]) => selector.trim());
    expect(round).toEqual([".shop__row input"]);
  });

  it.each([[".button", "button"], [".choice", "control"], [".notice", "control"], [".tile", "tile"], [".state", "panel"], [".card", "panel"]])(
    "%s uses the %s radius", (selector, radius) => {
      expect(rule(selector)).toContain(`border-radius: var(--radius-${radius})`);
    });
});

describe("type", () => {
  it("is one typeface in the two weights that are loaded, on one scale of sizes", () => {
    expect([...tokens.matchAll(/"([^"]+)", system-ui/g)].map((match) => match[1])).toEqual(["Shelf Text"]);
    expect(styles).not.toMatch(/font(-weight)?:\s*(500|700|800|bold)/);
    const sizes = [...styles.matchAll(/font(?:-size)?:\s*(?:\d{3} )?([^;}/]*(?:px|--size-\w+\)))/g)].map((match) => match[1]);
    expect(sizes.filter((size) => !/^var\(--size-(tab|small|text|large|title|head)\)$/.test(size))).toEqual(["16px"]); // the fields iOS would zoom into
  });
});

describe("colour", () => {
  it("keeps green for main buttons, links, the current page, levels and the name FORAGE", () => {
    const green = [...styles.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, , body]) => /var\(--green(-text)?\)/.test(body)).map(([, selector]) => selector.trim());
    expect(green.sort()).toEqual([".brand", ".button--primary", ".button--tertiary", ".level > span", ".more summary", '.nav__item[aria-current="page"]', ".scan", ".skip-link"].sort());
  });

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
