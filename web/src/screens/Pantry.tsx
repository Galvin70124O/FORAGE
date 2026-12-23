// Pantry check: the shelf by type of food, and one food's level in hand. "Check everything" walks the foods one at a time.
// On a laptop the shelf stays on the left while the food is checked on the right. The API (GET /api/pantry,
// POST /api/pantry/check) runs src/pantry.py and src/kitchen.py.
import { useEffect, useRef, useState } from "react";
import { useResource } from "../api/resource";
import type { components } from "../api/schema";
import { Async } from "../components/Async";
import { EmptyBlock, ShelfSkeleton } from "../components/Blocks";
import { Columns } from "../components/Columns";
import { PageHeader } from "../components/PageHeader";
import { NotChecked, ShelfItem, When, type PantryFood } from "../components/ShelfItem";
import { shareLeft } from "../food/Picture";
import { categoryLabel, isoDate, shortDate } from "../format";
import { t, useLang } from "../i18n";
import { Link } from "../router";
import { useWide } from "../shell/useWide";
import { PantryCheck } from "./PantryCheck";

type Screen = components["schemas"]["PantryScreen"];
type View = { kind: "list" } | { kind: "one"; food: string } | { kind: "queue"; foods: string[]; at: number; done: number };

const ONE_DAY_MS = 86_400_000;

/** Home's shelf opens one food here: /pantry?food=Milk. */
function firstView(): View {
  const food = new URLSearchParams(window.location.search).get("food");
  return food ? { kind: "one", food } : { kind: "list" };
}

export function Pantry() {
  const lang = useLang();
  const wide = useWide();
  const [day, setDay] = useState(isoDate(new Date()));
  const data = useResource<Screen>(`/api/pantry?day=${day}&lang=${lang}`);
  const [view, setView] = useState<View>(firstView);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeAt = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (!wide) window.scrollTo(0, 0); }, [view, wide]); // a phone shows the shelf or the food, never both
  useEffect(() => { if (notice) noticeAt.current?.focus({ preventScroll: true }); }, [notice]); // the check that had the focus is gone

  const back = (message: string) => { setView({ kind: "list" }); setNotice(message); data.refresh(); };
  const step = (done: number) => {
    if (view.kind !== "queue") return;
    if (view.at + 1 >= view.foods.length) back(t("all_done", { n: done }));
    else setView({ ...view, at: view.at + 1, done });
  };
  const saved = (food: string, left: string) => (view.kind === "queue" ? step(view.done + 1) : back(t("saved_check", { food, left })));
  const stop = () => { setView({ kind: "list" }); if (view.kind === "queue" && view.done > 0) data.refresh(); };

  const screen = data.status.state === "ok" ? data.status.data : null;
  const name = view.kind === "one" ? view.food : view.kind === "queue" ? view.foods[view.at] : null;
  const current = screen?.foods.find((food) => food.food === name) ?? null; // an address with a food nobody has: the shelf
  const open = (next: View) => { setNotice(null); setView(next); };

  const said = notice && <p className="notice" role="status" tabIndex={-1} ref={noticeAt}>{notice}</p>;
  const check = current && (
    <PantryCheck key={current.food} food={current} day={day} onSaved={(left) => saved(current.food, left)} onStop={stop}
                 queue={view.kind === "queue" ? { at: view.at, of: view.foods.length, onSkip: () => step(view.done) } : null} />
  );
  const all = screen && !screen.empty && (
    <button className="button button--primary button--wide" type="button"
            onClick={() => open({ kind: "queue", foods: screen.foods.map((food) => food.food), at: 0, done: 0 })}>{t("check_everything", { n: screen.foods.length })}</button>
  );
  const side = check || <div className="stack">{said}{all && <><p>{t("pick_to_check")}</p>{all}</>}</div>;
  return (
    <Columns label={t("title_pantry")} side={side}>
      {!wide && check ? <><h1 className="hidden">{t("title_pantry")}</h1>{check}</> : (
        <>
          <PageHeader title={t("title_pantry")} lead={lastCheck(screen, lang)} />
          <Async resource={data} skeleton={<ShelfSkeleton />}>
            {(loaded) => loaded.empty
              ? <EmptyBlock title={t("nothing_to_check")} body={t("nothing_to_check_body")}
                            action={<Link className="button button--primary" to="/bought">{t("log_purchase")}</Link>} />
              : (
                <>
                  {!wide && <div className="stack">{said}{all}<p className="muted">{t("check_one")}</p></div>}
                  <Shelves foods={loaded.foods} current={current?.food} onOpen={(food) => open({ kind: "one", food })} />
                  <AnotherDay day={day} onDay={setDay} />
                  <details className="more"><summary>{t("how_it_works")}</summary><p className="hint">{t("how_it_works_body")}</p></details>
                </>
              )}
          </Async>
        </>
      )}
    </Columns>
  );
}

function lastCheck(screen: Screen | null, lang: ReturnType<typeof useLang>): string | undefined {
  const days = (screen?.foods ?? []).map((food) => food.last_check).filter((day): day is string => Boolean(day)).sort();
  return days.length > 0 ? t("last_check_on", { date: shortDate(days[days.length - 1], lang) }) : undefined;
}

function AnotherDay({ day, onDay }: { day: string; onDay: (day: string) => void }) {
  const tomorrow = isoDate(new Date(Date.now() + ONE_DAY_MS));
  const today = isoDate(new Date());
  return (
    <details className="more" open={day !== today}>
      <summary>{t("checked_another_day")}</summary>
      <div className="fields">
        <label className="field">{t("date")}
          <input type="date" value={day} max={tomorrow} onChange={(event) => onDay(event.target.value || today)} />
        </label>
      </div>
    </details>
  );
}

/** Each type of food starts a new shelf; types with only one food share the last one, each under its own label. */
function Shelves({ foods, current, onOpen }: { foods: PantryFood[]; current?: string; onOpen: (food: string) => void }) {
  const types = new Map<string, PantryFood[]>();
  for (const food of foods) {
    const type = categoryLabel(food.category);
    types.set(type, [...(types.get(type) ?? []), food]);
  }
  const sorted = [...types].sort(([a], [b]) => a.localeCompare(b));
  const own = sorted.filter(([, its]) => its.length > 1);
  const alone = sorted.filter(([, its]) => its.length === 1);
  const item = (food: PantryFood, type?: string) => (
    <ShelfItem key={food.food} food={food.food} category={food.category} share={shareLeft(food)} amount={food.expected_text} type={type}
               current={food.food === current} onOpen={() => onOpen(food.food)}>
      {food.expected > 0 && food.days_left !== null && <When daysLeft={food.days_left} />}
      <NotChecked food={food} />
    </ShelfItem>
  );
  return (
    <>
      {own.map(([type, its], i) => (
        <section key={type} aria-labelledby={`type-${i}`}>
          <div className="shelf-head"><h2 id={`type-${i}`}>{type}</h2></div>
          <ul className="shelf" aria-labelledby={`type-${i}`}>{its.map((food) => item(food))}</ul>
        </section>
      ))}
      {alone.length > 0 && <ul className="shelf shelf--mixed">{alone.map(([type, [food]]) => item(food, type))}</ul>}
    </>
  );
}
