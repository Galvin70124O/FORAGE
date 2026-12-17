// DESIGN.md section 5: buttons are 10px, inputs are square, cards are 2px. Read from the CSS itself so a stray rule fails.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const tokens = readFileSync("src/styles/tokens.css", "utf8");
const app = readFileSync("src/styles/app.css", "utf8");

function rule(selector: string): string {
  const escaped = selector.replace(/[.[\]"=]/g, "\\$&");
  const match = app.match(new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`, "m"));
  if (!match) throw new Error(`no rule for ${selector}`);
  return match[1];
}

describe("shape tokens", () => {
  it("rounds buttons to 10px, keeps inputs square and cards at 2px", () => {
    expect(tokens).toMatch(/--radius-button:\s*10px/);
    expect(tokens).toMatch(/--radius-control:\s*0\s*;/);
    expect(tokens).toMatch(/--radius-card:\s*2px/);
  });

  it.each([".button", ".icon-button", ".nav__item", ".lang__choice, .choice"])("%s uses the button radius", (selector) => {
    expect(rule(selector)).toContain("border-radius: var(--radius-button)");
  });

  it("gives the active tab and rail item a raised block instead of the old top bar", () => {
    expect(app).not.toContain(".tabbar .nav__item[aria-current=\"page\"]::before");
    expect(rule('.nav__item[aria-current="page"]')).toContain("background: var(--raised)");
  });

  it("dresses the file picker as a secondary button with the button radius", () => {
    expect(rule('.field input[type="file"]::file-selector-button')).toContain("border-radius: var(--radius-button)");
  });

  it("leaves the text fields square", () => {
    expect(rule(".field input, .field select, .field textarea")).toContain("border-radius: var(--radius-control)");
  });
});

describe("review findings (5.4)", () => {
  it("has no thick one-sided colour stripe on a card or bar (Impeccable: side-tab)", () => {
    expect(app).not.toMatch(/border-left:\s*[3-9]px solid/);
  });

  it("gives the tab bar and rail items a press state, as every other control has", () => {
    expect(app).toMatch(/\.nav__item:active\s*\{[^}]*background: var\(--raised\)/);
  });
});
