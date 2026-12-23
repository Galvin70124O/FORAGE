// A food's drawing, which is also its gauge: a pale copy behind, and the part that is left in full colour in front.
import type { CSSProperties } from "react";
import { DRAW, EXTRA, drawingFor } from "./drawings";

/** The fields of an API food that say how full it is. An API older than this app leaves the second one out. */
export interface Stocked { expected: number; after_purchase?: number | null }

/** How much of the last purchase is left, 0 to 1, or null when the API can't say: then nothing is drawn as used up. */
export function shareLeft({ expected, after_purchase: after }: Stocked): number | null {
  if (after == null || after <= 0) return null;
  return Math.min(Math.max(expected / after, 0), 1);
}

/** The clip that leaves `share` of a drawing in colour, measured on the food itself and not the empty box above it. */
export function clipFor(drawing: string, share: number): string {
  const [top] = DRAW[drawing];
  return `inset(${((top + (90 - top) * (1 - share)) / 96 * 100).toFixed(2)}% 0 0 0)`;
}

// The markup comes from drawings.ts only: a typed name can choose a drawing but never becomes part of one.
const Shapes = ({ body }: { body: string }) => (
  <svg viewBox="0 0 96 96" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: body }} />
);

interface Props {
  food: string;
  category?: string | null;
  /** 1 full, 0 finished; null or left out: not known, so all of it in colour. */
  share?: number | null;
}

/** Decoration: the amount beside it says the same in words, so it is hidden from screen readers. */
export function Picture({ food, category, share }: Props) {
  const drawing = drawingFor(food, category);
  const [top, body] = DRAW[drawing];
  const style = { "--top": top } as CSSProperties; // where the food starts on its grid: a row centres it by this
  if (share == null) return <span className="pic" style={style}><Shapes body={body} /></span>;
  return (
    <span className="pic" style={style}>
      <span className="pic__used"><Shapes body={body} /></span>
      <span className="pic__left" style={{ clipPath: clipFor(drawing, share) }}><Shapes body={body} /></span>
    </span>
  );
}

export const Extra = ({ name }: { name: keyof typeof EXTRA }) => <span className="pic"><Shapes body={EXTRA[name][1]} /></span>;
