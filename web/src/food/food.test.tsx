// @vitest-environment jsdom
// The food drawings: which one a typed name gets, and how much of it is in colour.
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DRAW, drawingFor } from "./drawings";
import { Picture, clipFor, shareLeft } from "./Picture";

describe("drawingFor", () => {
  it.each([
    ["Spinach", "spinach"], ["Tomatoes", "tomato"], ["eggs", "eggs"], ["Potatoes (2 kg)", "potato"],
    ["Mustard oil", "oil"], ["Toor dal", "dal"], ["Palak", "spinach"], ["தயிர்", "curd"], ["दूध", "milk"],
  ])("%s is drawn as %s", (food, drawing) => {
    expect(drawingFor(food, null)).toBe(drawing);
  });

  it("uses the type's drawing for a name it doesn't know, whatever way the type is written", () => {
    expect(drawingFor("Murukku", "Snacks")).toBe("cat_snacks");
    expect(drawingFor("Zorbo", " dairy ")).toBe("cat_dairy");
  });

  it("never draws a food as what it is mixed with or made from", () => {
    expect(drawingFor("Paneer in salt water", "Dairy")).toBe("paneer");
    expect(drawingFor("Banana chips with rock salt", "Snacks")).toBe("cat_snacks");
    expect(drawingFor("Mango pickle", "Essentials")).toBe("cat_essentials");
    expect(drawingFor("Orange juice", null)).toBe("cat_other");
  });

  it.each([["Zorbo", null], ["Zorbo", undefined], ["Zorbo", "Pet food"], ["constructor", "__proto__"], ["cat_dairy", null], ["", ""]])(
    "gives %s (%s) the cloth bag", (food, category) => {
      expect(drawingFor(food, category)).toBe("cat_other");
    });

  it("has a drawing for every type the app offers", () => {
    for (const type of ["dairy", "vegetables", "fruits", "grains", "pulses", "bakery", "protein", "snacks", "essentials",
      "other", "meat", "eggs", "spices", "oil"]) expect(DRAW, type).toHaveProperty(`cat_${type}`);
  });
});

describe("shareLeft", () => {
  it("is what is on hand out of what there was after the last purchase", () => {
    expect(shareLeft({ expected: 2.5, after_purchase: 5 })).toBe(0.5);
    expect(shareLeft({ expected: 0, after_purchase: 5 })).toBe(0);
    expect(shareLeft({ expected: 5.01, after_purchase: 5 })).toBe(1);
  });
  it.each([null, undefined, 0])("is unknown, not a guess, when the API says %s", (after) => {
    expect(shareLeft({ expected: 2, after_purchase: after })).toBeNull();
  });
});

describe("Picture", () => {
  const drawn = (share?: number | null) => render(<Picture food="Milk" share={share} />).container;

  it("draws all of a food in colour when its level is not known", () => {
    expect(drawn(null).querySelector(".pic__used")).toBeNull();
    expect(drawn().querySelectorAll("svg")).toHaveLength(1);
  });

  it("colours only the part that is left, measured from the top of the food", () => {
    expect(drawn(0.5).querySelector<HTMLElement>(".pic__left")?.style.clipPath).toContain("inset(53.13%");
    expect(clipFor("milk", 0)).toBe("inset(93.75% 0 0 0)"); // the shelf line
    expect(clipFor("milk", 1)).toBe("inset(12.50% 0 0 0)"); // the top of the packet, not of the box
  });

  it("is hidden from screen readers: the amount beside it says the same", () => {
    for (const svg of drawn(0.5).querySelectorAll("svg")) expect(svg.getAttribute("aria-hidden")).toBe("true");
  });
});
