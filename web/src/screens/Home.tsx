// Home: the kitchen shelf. What is past its date, what to use today, then everything else in order of days left, with the
// money wasted near the top and the shopping list beside it on a laptop. The API works everything out; this screen
// orders, words and lays out its answers. Its three requests run together and each part shows as soon as its own is in.
import { TriangleAlert } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useResource, type Resource } from "../api/resource";
import type { components } from "../api/schema";
import { Async } from "../components/Async";
import { ShelfSkeleton, Skeleton } from "../components/Blocks";
import { Columns } from "../components/Columns";
import { ShelfItem, StockedItem, checkLink, type PantryFood } from "../components/ShelfItem";
import { ShopList } from "../components/ShopList";
import { Extra, Picture, shareLeft } from "../food/Picture";
import { chipFor, chipText, isoDate, rupees } from "../format";
import { t, useLang } from "../i18n";
import { Link } from "../router";
import { useWide } from "../shell/useWide";

type Shelf = components["schemas"]["PantryScreen"];
type Figures = components["schemas"]["HomeFigures"];
type List = components["schemas"]["ShoppingList"];

const PHONE_FOODS = 9; // the most urgent ones, before "Show all"
const LAPTOP_FOODS = 24;
const STARTERS = ["Milk", "Bread", "Eggs", "Rice", "Onion", "Tomato", "Potato", "Banana", "Curd"]; // an empty shelf's outline

/** What is on hand, soonest to go off first; a food with no date comes last, never first. */
export const bySoonest = (foods: PantryFood[]): PantryFood[] =>
  foods.filter((food) => food.expected > 0).sort((a, b) => (a.days_left ?? Infinity) - (b.days_left ?? Infinity) || 0); // || 0: two without a date

export function Home() {
  const lang = useLang();
  const day = isoDate(new Date()); // the phone's day, not UTC
  const shelf = useResource<Shelf>(`/api/pantry?day=${day}&lang=${lang}`);
  const figures = useResource<Figures>(`/api/home?today=${day}&lang=${lang}`);
  const list = useResource<List>(`/api/shopping?today=${day}&lang=${lang}`);
  const parts: Resource<unknown>[] = [shelf, figures, list];
  const started = parts.some((part) => part.status.state === "ok");
  // Until something has loaded, one message for the whole page and not the same one three times.
  const waiting: Resource<unknown> = { ...(parts.find((part) => part.status.state === "signed_out") ?? shelf), retry: () => parts.forEach((part) => part.retry()) };
  const coming = waiting.status.state === "loading" || waiting.status.state === "waking";
  const side = started
    ? (
      <Async resource={list} skeleton={<Skeleton rows={6} />} quiet={[shelf, figures].some((part) => part.status.state === "waking")}>
        {(data) => <ShopList data={data} day={day} />}
      </Async>
    )
    : coming && <Skeleton rows={6} />;

  return (
    <Columns label={t("title_shopping")} side={side}>
      <h1 className="hidden">{t("title_home")}</h1>
      {started ? <Kitchen shelf={shelf} figures={figures} list={list} /> : <Async resource={waiting} skeleton={<ShelfSkeleton />}>{() => null}</Async>}
    </Columns>
  );
}

function Kitchen({ shelf, figures, list }: { shelf: Resource<Shelf>; figures: Resource<Figures>; list: Resource<List> }) {
  const wide = useWide();
  const [all, setAll] = useState(false);
  if (shelf.status.state === "ok" && shelf.status.data.empty) return <EmptyShelf />;

  const foods = shelf.status.state === "ok" ? bySoonest(shelf.status.data.foods) : [];
  const shown = all ? foods : foods.slice(0, wide ? LAPTOP_FOODS : PHONE_FOODS);
  const days = (food: PantryFood) => (food.days_left === null ? null : Math.floor(food.days_left));
  const past = shown.filter((food) => (days(food) ?? 0) < 0);
  const today = shown.filter((food) => days(food) === 0);
  const rest = shown.filter((food) => days(food) === null || (days(food) ?? 0) > 0);
  const dueToday = foods.filter((food) => days(food) === 0).length;
  const next = dueToday === 0 && rest[0] && days(rest[0]) !== null ? rest[0] : null; // a calm day's large food
  const onShelf = next ? rest.slice(1) : rest;
  const numbers = figures.status.state === "ok" ? figures.status.data : null;
  const toBuy = list.status.state === "ok" && list.status.data.shown ? list.status.data.items.length : 0;

  return (
    <>
      {past.length > 0 && (
        <section className="past" aria-labelledby="past">
          <h2 className="past__title" id="past"><TriangleAlert size={26} strokeWidth={2.25} aria-hidden="true" />{t("past_date")}</h2>
          <ul className="shelf" aria-labelledby="past">{past.map((food) => <StockedItem key={food.food} food={food} />)}</ul>
        </section>
      )}
      <div className="home__top">
        <Async resource={shelf} skeleton={<ShelfSkeleton />}>
          {() => (foods.length === 0 ? <UsedUp /> : <Today foods={today} count={dueToday} next={next} />)}
        </Async>
        <Async resource={figures} skeleton={<Skeleton rows={2} />} quiet={shelf.status.state === "waking"}>{(data) => <Month figures={data} />}</Async>
      </div>
      {numbers !== null && numbers.check_due_days !== null && (
        <div className="due">
          <p>{t("check_due", { days: numbers.check_due_days })}</p>
          <Link className="button button--tertiary" to="/pantry">{t("check_now")}</Link>
        </div>
      )}
      {onShelf.length > 0 && (
        <section aria-labelledby="shelf">
          <div className="shelf-head"><h2 id="shelf">{t("on_shelf")}</h2><p className="muted">{t("shelf_order")}</p></div>
          <ul className="shelf" aria-labelledby="shelf">{onShelf.map((food) => <StockedItem key={food.food} food={food} />)}</ul>
        </section>
      )}
      {shown.length < foods.length && (
        <button className="button button--secondary button--wide" type="button" onClick={() => setAll(true)}>{t("show_all_foods", { n: foods.length })}</button>
      )}
      {!wide && toBuy > 0 && <Link className="button button--tertiary" to="/shopping">{t("to_buy_count", { n: toBuy })}</Link>}
    </>
  );
}

/** The large food at the top: the one due today, all of them when there are several, or a calm day's next one. */
function Today({ foods, count, next }: { foods: PantryFood[]; count: number; next: PantryFood | null }) {
  const wide = useWide();
  if (count > 1) {
    return (
      <Hero title={t("today_foods", { n: count })}>
        <ul className="shelf" aria-labelledby="today">{foods.map((food) => <StockedItem key={food.food} food={food} />)}</ul>
      </Hero>
    );
  }
  const food = count === 1 ? foods[0] : next;
  if (count === 1 && !food) return null; // more foods are past their date than a phone shows: it is behind "Show all"
  if (!food) return <Hero calm title={t("today_nothing")}><p className="hero__foot" /></Hero>;
  const update = <Link className="button button--primary" to={checkLink(food.food)}>{t("home_sub_pantry")}</Link>;
  return (
    <Hero calm={count === 0} title={count === 0 ? t("today_nothing") : t("today_food", { food: food.food })}>
      <div className="hero__stand">
        <div className="hero__say">
          {count === 0 && <p className="hero__amount">{t("next_food", { food: food.food })}</p>}
          {count === 0 && <p>{chipText(chipFor(food.days_left))}</p>}
          <p className={count === 0 ? "muted" : "hero__amount"}>{t("check_left", { amount: food.expected_text })}</p>
          {wide && update}
        </div>
        <div className="hero__pic"><Picture food={food.food} category={food.category} share={shareLeft(food)} /></div>
      </div>
      <span className="plank" />
      {!wide && <div className="hero__foot">{update}</div>}
    </Hero>
  );
}

function Hero({ title, calm, children }: { title: string; calm?: boolean; children: ReactNode }) {
  return <section className={calm ? "hero hero--calm" : "hero"} aria-labelledby="today"><h2 id="today">{title}</h2>{children}</section>;
}

/** The month's money: what was thrown away, large, and what was spent. Unknown is said in words, never as a zero. */
function Month({ figures: { glance, use_first: soon } }: { figures: Figures }) {
  if (!glance) return null;
  const notes = glance.notes.map((note) => note.key);
  const atRisk = soon.filter((food) => food.risk_value !== null && (food.days_left === null || food.days_left >= 0)).map((food) => food.food);
  return (
    <section className="waste" aria-label={t("stat_wasted")}>
      <div className="waste__pic"><Extra name="bin" /></div>
      <div>
        {glance.show_waste && <p className="waste__sum num">{glance.wasted > 0 ? t("about_amount", { amount: rupees(glance.wasted) }) : rupees(0)}</p>}
        {glance.show_waste && <p>{glance.wasted > 0 ? t("stat_wasted") : t("no_waste_month")}</p>}
        {notes.includes("no_check_yet") && <p>{t("no_check_yet")}</p>}
        {!glance.show_waste && <Link className="button button--tertiary" to="/pantry">{t("do_pantry_check")}</Link>}
        <p className="muted">{notes.includes("month_quiet") ? t("month_quiet") : t("spent_amount", { amount: rupees(glance.spent) })}</p>
        {atRisk.length > 0 && <p className="muted">{t("may_not_finish", { foods: atRisk.join(", ") })}</p>}
      </div>
    </section>
  );
}

const UsedUp = () => (
  <Hero calm title={t("shelf_used_up")}>
    <div className="hero__foot"><Link className="button button--primary" to="/bought">{t("log_purchase")}</Link></div>
  </Hero>
);

/** Nothing logged yet: the shelf is there, in outline, and every food on it is a way to start. */
function EmptyShelf() {
  return (
    <>
      <Hero calm title={t("shelf_empty")}>
        <p className="hero__say">{t("start_body")}</p>
        <div className="hero__foot"><Link className="button button--primary" to="/bought">{t("log_purchase")}</Link></div>
      </Hero>
      <section aria-labelledby="starters">
        <div className="shelf-head"><h2 id="starters">{t("starter_foods")}</h2><p className="muted">{t("tap_to_add")}</p></div>
        <ul className="shelf" aria-labelledby="starters">
          {STARTERS.map((food) => <ShelfItem key={food} food={food} share={0} to={`/bought?food=${encodeURIComponent(food)}`} />)}
        </ul>
      </section>
    </>
  );
}
