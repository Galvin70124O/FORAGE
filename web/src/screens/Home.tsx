// Home (BUILD_PLAN 2.5): what to use first, what may go to waste, the month at a glance. The API (GET /api/home) runs
// src/home.py; this screen only words and lays out its figures.
import { useState } from "react";
import { useResource } from "../api/resource";
import type { components } from "../api/schema";
import { Async } from "../components/Async";
import { EmptyBlock, Skeleton } from "../components/Blocks";
import { FoodCard } from "../components/FoodCard";
import { PageHeader } from "../components/PageHeader";
import { indian, isoDate, rupees, shortDate } from "../format";
import { t, useLang, type Key } from "../i18n";
import { Link } from "../router";

type Figures = components["schemas"]["HomeFigures"];
type Food = components["schemas"]["UseFirstItem"];
type Glance = components["schemas"]["Glance"];

const SHOWN = 5; // food cards before "Show all", so the month's figures stay in view
const LONG_FIGURE = 8; // characters: a longer figure ("₹12,76,500") is set smaller so it fits its tile on one line
const UNKNOWN = "—"; // a figure that cannot be worked out yet: never a misleading ₹0 or 0

export function Home() {
  const lang = useLang();
  const home = useResource<Figures>(`/api/home?today=${isoDate(new Date())}&lang=${lang}`); // the phone's day, not UTC
  return (
    <>
      <PageHeader title={t("title_home")} lead={t("home_purpose")} />
      <Async resource={home} skeleton={<Skeleton rows={6} />}>{(figures) => <HomeBody figures={figures} />}</Async>
    </>
  );
}

function HomeBody({ figures }: { figures: Figures }) {
  if (figures.empty || !figures.glance) {
    return (
      <EmptyBlock title={t("start_title")} body={t("start_body")}
                  action={<Link className="button button--primary" to="/bought">{t("log_purchase")}</Link>} />
    );
  }
  return (
    <div className="stack">
      {figures.check_due_days !== null && (
        <div className="card banner">
          <p>{t("check_due", { days: figures.check_due_days })}</p>
          <Link className="button button--secondary" to="/pantry">{t("check_now")}</Link>
        </div>
      )}
      <UseFirst foods={figures.use_first} />
      <AtAGlance glance={figures.glance} />
    </div>
  );
}

function riskNote(food: Food): string | null {
  if (food.risk_value === null) return null;
  return food.risk_value ? t("risk_note", { amount: indian(food.risk_value) }) : t("risk_note_plain");
}

function UseFirst({ foods }: { foods: Food[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? foods : foods.slice(0, SHOWN); // soonest first, so the cut keeps the most urgent
  return (
    <section aria-labelledby="use-first">
      <h2 id="use-first">{t("use_first")}</h2>
      {foods.length === 0 ? <p className="lead">{t("nothing_expiring")}</p> : (
        <ul className="foods" aria-labelledby="use-first">
          {shown.map((food) => (
            <FoodCard key={food.food} food={food.food} amount={food.amount} daysLeft={food.days_left}
                      category={food.category} note={riskNote(food)} />
          ))}
        </ul>
      )}
      {!all && foods.length > SHOWN && (
        <button className="button button--tertiary" type="button" onClick={() => setAll(true)}>{t("show_all", { n: foods.length })}</button>
      )}
    </section>
  );
}

function AtAGlance({ glance }: { glance: Glance }) {
  const lang = useLang();
  const tiles: [string, string][] = [
    [rupees(glance.spent), t("stat_spent")],
    [glance.show_waste ? rupees(glance.wasted) : UNKNOWN, t("stat_wasted")],
    [glance.list_shown && glance.to_buy !== null ? String(glance.to_buy) : UNKNOWN, t("stat_to_buy")],
    [glance.last_check ? shortDate(glance.last_check, lang) : UNKNOWN, t("stat_last_check")],
  ];
  const notes = glance.notes.map(({ key, values }) =>
    t(key as Key, key === "smarter_after" ? { ...values, s: values.weeks === 1 ? "" : "s" } : values));
  return (
    <section aria-labelledby="at-a-glance">
      <h2 id="at-a-glance">{t("at_a_glance")}</h2>
      <ul className="stats">
        {tiles.map(([value, label]) => (
          <li className="stat" key={label}><p className={value.length > LONG_FIGURE ? "stat__value stat__value--long" : "stat__value"}>{value}</p><p className="stat__label">{label}</p></li>
        ))}
      </ul>
      {notes.length > 0 && <p className="hint">{notes.join(" ")}</p>}
      {!glance.list_shown
        ? <Link className="button button--tertiary" to="/pantry">{t("do_pantry_check")}</Link>
        : glance.to_buy ? <Link className="button button--tertiary" to="/shopping">{t("open_list")}</Link> : null}
    </section>
  );
}
