// Home: the kitchen shelf. What is past its date, what to use today, then everything else in order of days left, with the
// money wasted near the top and the shopping list beside it on a laptop. The API (GET /api/home/all) works
// everything out and answers once with the figures, the pantry and the shopping list; this screen orders and words them.
import { TriangleAlert } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useResource } from "../api/resource";
import type { components } from "../api/schema";
import { Async } from "../components/Async";
import { ShelfSkeleton, Skeleton } from "../components/Blocks";
import { Columns } from "../components/Columns";
import { Level, ShelfItem, StockedItem, checkLink, type PantryFood } from "../components/ShelfItem";
import { ShopList } from "../components/ShopList";
import { Picture, shareLeft } from "../food/Picture";
import { isoDate, rupees } from "../format";
import { t, useLang } from "../i18n";
import { Link } from "../router";
import { useWide } from "../shell/useWide";

type Screen = components["schemas"]["HomeScreen"];

const PHONE_FOODS = 9; // the most urgent ones, before "Show all"
const LAPTOP_FOODS = 24;
const STARTERS = ["Milk", "Bread", "Eggs", "Rice", "Onion", "Tomato", "Potato", "Banana", "Curd"]; // an empty shelf's outline

/** What is on hand, soonest to go off first; a food with no date comes last, never first. */
export const bySoonest = (foods: PantryFood[]): PantryFood[] =>
  foods.filter((food) => food.expected > 0).sort((a, b) => (a.days_left ?? Infinity) - (b.days_left ?? Infinity) || 0); // || 0: two without a date

export function Home() {
  const lang = useLang();
  const day = isoDate(new Date()); // the phone's day, not UTC
  const home = useResource<Screen>(`/api/home/all?today=${day}&lang=${lang}`);
  const { status } = home;
  const coming = status.state === "loading" || status.state === "waking"; // the page says what is wrong, once; the side only waits
  const side = status.state === "ok" ? <ShopList data={status.data.shopping} day={day} /> : coming && <Skeleton rows={6} />;

  return (
    <Columns label={t("title_shopping")} side={side}>
      <h1 className="hidden">{t("title_home")}</h1>
      <Async resource={home} skeleton={<div className="foods"><ShelfSkeleton /></div>}>{(data) => <Kitchen {...data} />}</Async>
    </Columns>
  );
}

function Kitchen({ pantry, figures, shopping }: Screen) {
  const wide = useWide();
  const [all, setAll] = useState(false);
  if (pantry.empty) return <EmptyShelf />;

  const foods = bySoonest(pantry.foods);
  const shown = all ? foods : foods.slice(0, wide ? LAPTOP_FOODS : PHONE_FOODS);
  const days = (food: PantryFood) => (food.days_left === null ? null : Math.floor(food.days_left));
  const past = shown.filter((food) => (days(food) ?? 0) < 0);
  const today = shown.filter((food) => days(food) === 0);
  const dated = shown.filter((food) => (days(food) ?? 0) > 0);
  const undated = shown.filter((food) => days(food) === null);
  const dueToday = foods.filter((food) => days(food) === 0).length;
  const toBuy = (shopping.shown ? shopping.items.length : 0) + (shopping.own ?? []).length;

  return (
    <>
      {past.length > 0 && (
        <section className="past foods" aria-labelledby="past">
          <h2 className="past__title" id="past"><TriangleAlert size={22} aria-hidden="true" />{t("past_date")}</h2>
          <Foods foods={past} label="past" />
        </section>
      )}
      {foods.length === 0 ? <UsedUp /> : <Today foods={today} count={dueToday} />}
      <div className="month">
        <Month figures={figures} />
        {figures.check_due_days !== null && (
          <div className="due">
            <p>{t("check_due", { days: figures.check_due_days })}</p>
            <Link className="button button--tertiary" to="/pantry">{t("check_now")}</Link>
          </div>
        )}
      </div>
      {dated.length + undated.length > 0 && (
        <section className="foods" aria-labelledby="shelf">
          <div className="shelf-head">
            <h2 id="shelf">{t("on_shelf")}</h2>
            <p className="muted" id={dated.length > 0 ? undefined : "undated"}>{t(dated.length > 0 ? "shelf_order" : "no_dates")}</p>
          </div>
          {dated.length > 0 && <Foods foods={dated} label="shelf" />}
          {dated.length > 0 && undated.length > 0 && <p className="foods__undated muted" id="undated">{t("no_dates")}</p>}
          {undated.length > 0 && <Foods foods={undated} label="undated" />}
        </section>
      )}
      {shown.length < foods.length && (
        <button className="button button--secondary button--wide" type="button" onClick={() => setAll(true)}>{t("show_all_foods", { n: foods.length })}</button>
      )}
      {!wide && toBuy > 0 && <Link className="button button--tertiary" to="/shopping">{t("to_buy_count", { n: toBuy })}</Link>}
    </>
  );
}

/** Foods side by side on a phone, one to a line where there is room; `label` is the id of the words above them. */
const Foods = ({ foods, label }: { foods: PantryFood[]; label: string }) => (
  <ul className="shelf" aria-labelledby={label}>{foods.map((food) => <StockedItem key={food.food} food={food} />)}</ul>
);

/** What is due today: one food large, or all of them when there are several. A calm day is only a heading. */
function Today({ foods, count }: { foods: PantryFood[]; count: number }) {
  if (count === 0) return <h2 className="calm">{t("today_nothing")}</h2>;
  if (count > 1) {
    return (
      <section className="hero foods" aria-labelledby="today">
        <h2 id="today">{t("today_foods", { n: count })}</h2>
        <Foods foods={foods} label="today" />
      </section>
    );
  }
  const [food] = foods;
  if (!food) return null; // more foods are past their date than a phone shows: it is behind "Show all"
  const share = shareLeft(food);
  return (
    <section className="hero hero--one" aria-labelledby="today">
      <div className="hero__pic"><Picture food={food.food} category={food.category} share={share} /></div>
      <div className="hero__say">
        <h2 id="today">{t("today_food", { food: food.food })}</h2>
        <p>{t("check_left", { amount: food.expected_text })}</p>
        <Level share={share} />
      </div>
      <Link className="button button--primary" to={checkLink(food.food)}>{t("home_sub_pantry")}</Link>
    </section>
  );
}

/** Nothing on the shelf: what to do about it. */
const Start = ({ title, children }: { title: string; children?: ReactNode }) => (
  <section className="hero hero--calm" aria-labelledby="today">
    <h2 id="today">{title}</h2>
    {children}
    <Link className="button button--primary" to="/bought">{t("log_purchase")}</Link>
  </section>
);

/** The month's money: what was thrown away and what was spent. Unknown is said in words, never as a zero. */
function Month({ figures: { glance, use_first: soon } }: { figures: Screen["figures"] }) {
  if (!glance) return null;
  const notes = glance.notes.map((note) => note.key);
  const atRisk = soon.filter((food) => food.risk_value !== null && (food.days_left === null || food.days_left >= 0)).map((food) => food.food);
  return (
    <section className="money" aria-label={t("this_month")}>
      {glance.show_waste && <p><b className="num">{glance.wasted > 0 ? t("about_amount", { amount: rupees(glance.wasted) }) : rupees(0)}</b>{t("stat_wasted")}</p>}
      {!notes.includes("month_quiet") && <p><b className="num">{rupees(glance.spent)}</b>{t("stat_spent")}</p>}
      {notes.includes("month_quiet") && <p className="money__note">{t("month_quiet")}</p>}
      {notes.includes("no_check_yet") && <p className="money__note">{t("no_check_yet")}</p>}
      {!glance.show_waste && <Link className="button button--tertiary" to="/pantry">{t("do_pantry_check")}</Link>}
      {atRisk.length > 0 && <p className="money__note">{t("may_not_finish", { foods: atRisk.join(", ") })}</p>}
    </section>
  );
}

const UsedUp = () => <Start title={t("shelf_used_up")} />;

/** Nothing logged yet: the shelf is there, in outline, and every food on it is a way to start. */
function EmptyShelf() {
  return (
    <>
      <Start title={t("shelf_empty")}><p>{t("start_body")}</p></Start>
      <section aria-labelledby="starters">
        <div className="shelf-head"><h2 id="starters">{t("starter_foods")}</h2><p className="muted">{t("tap_to_add")}</p></div>
        <ul className="shelf" aria-labelledby="starters">
          {STARTERS.map((food) => <ShelfItem key={food} food={food} share={0} to={`/bought?food=${encodeURIComponent(food)}`} />)}
        </ul>
      </section>
    </>
  );
}
