// A food standing on a shelf: its drawing filled to what is left, its name, the amount and how soon it goes off.
import type { ReactNode } from "react";
import type { components } from "../api/schema";
import { Picture, shareLeft } from "../food/Picture";
import { chipFor, chipText } from "../format";
import { t } from "../i18n";
import { Link } from "../router";

export type PantryFood = components["schemas"]["PantryFood"];

/** Where a food's own check opens. */
export const checkLink = (food: string): string => `/pantry?food=${encodeURIComponent(food)}`;

/** How soon a food goes off, louder as it gets closer: quiet, bold, then a red tag. */
export function When({ daysLeft }: { daysLeft: number | null }) {
  const chip = chipFor(daysLeft);
  const past = chip.key === "chip_expired";
  const look = { gone: past ? "tag tag--past" : "tag", soon: "days days--soon", quiet: "days" }[chip.tone];
  return <span className={look}>{chipText(chip)}</span>;
}

/** Never checked (`null`): said in words. An API older than this app leaves the field out, and then nothing is said. */
export const NotChecked = ({ food }: { food: Pick<PantryFood, "last_check"> }) =>
  food.last_check === null ? <span className="days">{t("not_checked")}</span> : null;

/** How much is left, as a thin bar. Not known: no bar, never a guess. The amount beside it says it in words. */
export const Level = ({ share }: { share: number | null | undefined }) =>
  share == null ? null : <span className="level"><span style={{ width: `${Math.round(share * 100)}%` }} /></span>;

interface Props {
  food: string;
  category?: string | null;
  share?: number | null;
  amount?: string | null;
  /** The kind of food, above the first one of its kind. */
  type?: string;
  /** What to do when tapped: open an address, or call a function. Neither: it only stands there. */
  to?: string;
  onOpen?: () => void;
  current?: boolean;
  children?: ReactNode;
}

export function ShelfItem({ food, category, share, amount, type, to, onOpen, current, children }: Props) {
  const inside = (
    <>
      <span className="item__type">{type}</span>
      <span className="item__pic"><Picture food={food} category={category} share={share} /></span>
      <span className="plank" />
      <span className="item__text">
        <span className="item__name" title={food}>{food}</span>
        {amount && <span className="item__amount">{amount}</span>}
        {amount && <Level share={share} />}
        {children}
      </span>
    </>
  );
  const now = current ? "true" : undefined;
  if (to) return <li className="item"><Link className="item__go" to={to}>{inside}</Link></li>;
  if (onOpen) return <li className="item"><button className="item__go" type="button" aria-current={now} onClick={onOpen}>{inside}</button></li>;
  return <li className="item">{inside}</li>;
}

/** A food from the pantry on Home's shelf. Without a date, the list's own words say so once; a screen reader gets it each time. */
export function StockedItem({ food }: { food: PantryFood }) {
  return (
    <ShelfItem food={food.food} category={food.category} share={shareLeft(food)} amount={food.expected_text} to={checkLink(food.food)}>
      {food.days_left === null ? <><span className="hidden">{t("chip_no_date")}</span><NotChecked food={food} /></> : <When daysLeft={food.days_left} />}
    </ShelfItem>
  );
}
