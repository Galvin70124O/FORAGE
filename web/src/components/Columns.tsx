// The laptop's two sides: the shelf on the left, the list (or the food in hand) on the right. A phone shows one of them:
// the page, or the food in hand. Both keep the same place in the tree at every width, so turning a tablet across 900 px
// only moves a half-filled form and never starts it again.
import type { ReactNode } from "react";
import { useWide } from "../shell/useWide";

interface Props {
  children: ReactNode;
  side: ReactNode;
  label: string;
  /** The side is the main thing: give it more room. */
  list?: boolean;
  /** The side holds the food in hand: a phone shows it in place of the page, under this title for screen readers. */
  inHand?: string | false;
}

export function Columns({ children, side, label, list, inHand }: Props) {
  const wide = useWide();
  const cols = list ? "cols cols--list" : "cols";
  return (
    <div className={wide ? cols : undefined}>
      <div className="page" hidden={!wide && Boolean(inHand)}>{children}</div>
      {(wide || inHand) && (
        <div className={wide ? "side" : "page"} role={wide ? "complementary" : undefined} aria-label={wide ? label : undefined}>
          <div className={wide ? "side__in" : undefined}>
            {!wide && <h1 className="hidden">{inHand}</h1>}
            {side}
          </div>
        </div>
      )}
    </div>
  );
}
