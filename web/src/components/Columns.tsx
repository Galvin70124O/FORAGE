// The laptop's two sides: the shelf on the left, the list (or the food in hand) on the right. A phone shows the page only,
// and each screen says there where the other side goes.
import type { ReactNode } from "react";
import { useWide } from "../shell/useWide";

interface Props { children: ReactNode; side: ReactNode; label: string; /** the side is the main thing: give it more room */ list?: boolean }

export function Columns({ children, side, label, list }: Props) {
  const page = <div className="page">{children}</div>;
  if (!useWide()) return page;
  return (
    <div className={list ? "cols cols--list" : "cols"}>
      {page}
      <aside className="side" aria-label={label}><div className="side__in">{side}</div></aside>
    </div>
  );
}
