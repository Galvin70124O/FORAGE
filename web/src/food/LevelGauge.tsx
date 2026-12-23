// How much is left, set by dragging the food's level (or the knob) down, tapping a word, or the arrow keys. The four words
// are native radio buttons, so the keyboard and screen readers work without a line of code here; dragging is an extra.
import { GripHorizontal } from "lucide-react";
import { useState, type PointerEvent } from "react";
import { t } from "../i18n";
import { Picture } from "./Picture";

export const LEVELS = ["full", "half", "almost_empty", "finished"] as const;
export type Level = (typeof LEVELS)[number];

const SHARE = [1, 0.5, 0.1, 0]; // how much colour each level leaves: the shares src/kitchen.py LEVELS saves
const FIRST = 28, STEP = 56; // px: the stops are evenly spaced for a thumb (.stops in shelf.css), whatever their shares
const LAST = LEVELS.length - 1;

/** Between two stops the colour drops evenly from one's share to the next one's. */
export function shareAt(position: number): number {
  const above = Math.min(Math.floor(position), LAST - 1);
  return SHARE[above] + (SHARE[above + 1] - SHARE[above]) * (position - above);
}
/** Where a share sits between the stops: the other way round. */
export function positionOf(share: number): number {
  const above = Math.max(0, SHARE.findIndex((_, i) => i < LAST && share >= SHARE[i + 1]));
  return above + (SHARE[above] - Math.min(share, 1)) / (SHARE[above] - SHARE[above + 1]);
}

interface Drag { id: number; y: number; from: number; at: number }
interface Props {
  food: string;
  category: string | null;
  /** The level the app expects, 0 to 1: where the gauge stands until something is chosen, and a mark after that. */
  expected: number;
  level: Level | null;
  onPick: (level: Level) => void;
}

export function LevelGauge({ food, category, expected, level, onPick }: Props) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const guess = positionOf(expected);
  const resting = level === null ? guess : LEVELS.indexOf(level);
  const at = drag?.at ?? resting;

  const moved = (event: PointerEvent, from: Drag) => Math.max(0, Math.min(LAST, from.from + (event.clientY - from.y) / STEP));
  const handle = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (drag || event.button !== 0) return; // a second finger does not move it
      event.currentTarget.setPointerCapture?.(event.pointerId);
      setDrag({ id: event.pointerId, y: event.clientY, from: resting, at: resting });
    },
    onPointerMove: (event: PointerEvent) => { if (drag?.id === event.pointerId) setDrag({ ...drag, at: moved(event, drag) }); },
    onPointerUp: (event: PointerEvent) => {
      if (drag?.id !== event.pointerId) return;
      const end = moved(event, drag);
      setDrag(null);
      if (end !== drag.from) onPick(LEVELS[Math.round(end)]); // a tap that did not move chooses nothing
    },
    onPointerCancel: () => setDrag(null),
  };

  return (
    <fieldset className={`gauge${level !== null || drag ? " gauge--chosen" : ""}${drag ? " gauge--dragging" : ""}`}>
      <legend className="hidden">{t("how_much_left")}</legend>
      <div className="gauge__pic" data-testid="gauge-picture" {...handle}><Picture food={food} category={category} share={shareAt(at)} /></div>
      <div className="gauge__track" aria-hidden="true" {...handle}>
        <span className="gauge__expect" style={{ transform: `translateY(${FIRST + guess * STEP}px)` }} />
        <span className="gauge__knob" style={{ transform: `translateY(${FIRST + at * STEP}px)` }}><GripHorizontal size={22} /></span>
      </div>
      <div className="stops">
        {LEVELS.map((name) => (
          <label className="stop" key={name}>
            <input type="radio" name="level" checked={level === name} onChange={() => onPick(name)} />{t(`level_${name}`)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
