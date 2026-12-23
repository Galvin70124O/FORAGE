// @vitest-environment jsdom
// The pantry check's level: drag it, tap a word, or use the arrow keys. It only reports a choice; saving is the form's.
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { LEVELS, LevelGauge, positionOf, shareAt, type Level } from "./LevelGauge";

const STEP = 56; // px between two stops
function setup(expected = 1) {
  const picked = vi.fn();
  function Held() {
    const [level, setLevel] = useState<Level | null>(null);
    return <LevelGauge food="Milk" category="Dairy" expected={expected} level={level} onPick={(next) => { picked(next); setLevel(next); }} />;
  }
  render(<Held />);
  return { picked, picture: screen.getByTestId("gauge-picture") };
}
const drag = (on: HTMLElement, by: number) => {
  fireEvent.pointerDown(on, { pointerId: 1, button: 0, clientY: 100 });
  fireEvent.pointerMove(on, { pointerId: 1, clientY: 100 + by / 2 });
  fireEvent.pointerMove(on, { pointerId: 1, clientY: 100 + by });
};
const colour = () => document.querySelector<HTMLElement>(".pic__left")?.style.clipPath;

describe("the scale", () => {
  it("puts each level's own share on its stop, and back again", () => {
    expect([0, 1, 2, 3].map(shareAt)).toEqual([1, 0.5, 0.1, 0]);
    expect([1, 0.5, 0.1, 0].map(positionOf)).toEqual([0, 1, 2, 3]);
    expect(positionOf(0.75)).toBeCloseTo(0.5);
    expect(shareAt(positionOf(0.3))).toBeCloseTo(0.3);
  });
});

describe("dragging", () => {
  it("snaps to the nearest level when let go, and not before", () => {
    const { picked, picture } = setup();
    drag(picture, STEP * 1.2);
    expect(picked).not.toHaveBeenCalled();
    fireEvent.pointerUp(picture, { pointerId: 1, clientY: 100 + STEP * 1.2 });
    expect(picked.mock.calls).toEqual([["half"]]);
    expect(screen.getByRole("radio", { name: "Half" })).toBeChecked();
  });

  it("stops at Finished and at Full, however far the finger goes", () => {
    const { picked, picture } = setup();
    drag(picture, 900);
    fireEvent.pointerUp(picture, { pointerId: 1, clientY: 1000 });
    drag(picture, -900);
    fireEvent.pointerUp(picture, { pointerId: 1, clientY: -800 });
    expect(picked.mock.calls).toEqual([["finished"], ["full"]]);
  });

  it("lowers the colour with the finger, and puts it back if the drag is interrupted", () => {
    const { picked, picture } = setup();
    const before = colour();
    drag(picture, STEP);
    expect(colour()).not.toBe(before);
    fireEvent.pointerCancel(picture, { pointerId: 1 });
    expect(colour()).toBe(before);
    expect(picked).not.toHaveBeenCalled();
  });

  it("chooses nothing from a tap that did not move, or from a second finger", () => {
    const { picked, picture } = setup(0.5);
    fireEvent.pointerDown(picture, { pointerId: 1, button: 0, clientY: 100 });
    fireEvent.pointerDown(picture, { pointerId: 2, button: 0, clientY: 100 });
    fireEvent.pointerUp(picture, { pointerId: 2, clientY: 300 });
    fireEvent.pointerUp(picture, { pointerId: 1, clientY: 100 });
    expect(picked).not.toHaveBeenCalled();
  });
});

describe("without dragging", () => {
  it("takes a tap on a word", async () => {
    const { picked } = setup();
    await userEvent.setup().click(screen.getByText("Almost empty"));
    expect(picked).toHaveBeenLastCalledWith("almost_empty");
  });

  it("takes the arrow keys", async () => {
    const { picked } = setup();
    const user = userEvent.setup();
    await user.click(screen.getByRole("radio", { name: "Full" }));
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(picked.mock.calls.map(([level]) => level)).toEqual(LEVELS.slice(0, 3));
  });

  it("starts with nothing chosen: the level shown is only what the app expects", () => {
    setup(0.5);
    for (const radio of screen.getAllByRole("radio")) expect(radio).not.toBeChecked();
    expect(screen.getByRole("group", { name: "How much is left?" })).toBeInTheDocument();
  });
});
