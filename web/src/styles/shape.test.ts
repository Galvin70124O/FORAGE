// DESIGN.md section 5: softly rounded corners, all from three tokens. Read from the CSS itself so a stray rule fails.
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
  it("rounds what you tap or type in to 10px, cards to 12px and badges to 6px", () => {
    expect(tokens).toMatch(/--radius-control:\s*10px/);
    expect(tokens).toMatch(/--radius-card:\s*12px/);
    expect(tokens).toMatch(/--radius-small:\s*6px/);
  });

  it("takes every corner from a token", () => {
    const corners = [...app.matchAll(/border-radius:\s*([^;}]+)/g)].map((match) => match[1].trim());
    expect(corners.filter((corner) => !/^(var\(--radius-(control|card|small)\)|0| )+$/.test(corner))).toEqual([]);
  });

  it.each([".button", ".icon-button", ".nav__item", ".lang__choice, .choice", ".field input, .field select, .field textarea",
           ".notice", ".error"])("%s uses the control radius", (selector) => {
    expect(rule(selector)).toContain("border-radius: var(--radius-control)");
  });

  it.each([".card", ".state", ".bill__row", ".sheet", ".undo"])("%s uses the card radius", (selector) => {
    expect(rule(selector)).toMatch(/border-radius: var\(--radius-card\)/);
  });

  it.each([".pill", ".bill__saved", ".skeleton__bar"])("%s uses the small radius", (selector) => {
    expect(rule(selector)).toContain("border-radius: var(--radius-small)");
  });

  it("gives the active tab and rail item a raised block instead of the old top bar", () => {
    expect(app).not.toContain(".tabbar .nav__item[aria-current=\"page\"]::before");
    expect(rule('.nav__item[aria-current="page"]')).toContain("background: var(--raised)");
  });

  it("dresses the file picker as a secondary button with the control radius", () => {
    expect(rule('.field input[type="file"]::file-selector-button')).toContain("border-radius: var(--radius-control)");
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
