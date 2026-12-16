// Pantry (BUILD_PLAN 2.7): per food, tap Full / Half / Almost empty / Finished. "Check everything" walks the foods one
// at a time. The API (GET /api/pantry, POST /api/pantry/check) runs src/pantry.py and src/kitchen.py.
import { useEffect, useRef, useState } from "react";
import { useResource } from "../api/resource";
import type { components } from "../api/schema";
import { Async } from "../components/Async";
import { EmptyBlock, Skeleton } from "../components/Blocks";
import { PageHeader } from "../components/PageHeader";
import { categoryLabel, chipFor, chipText, isoDate } from "../format";
import { t, useLang } from "../i18n";
import { Link } from "../router";
import { PantryCard } from "./PantryCard";

type Screen = components["schemas"]["PantryScreen"];
type Food = components["schemas"]["PantryFood"];
type View = { kind: "list" } | { kind: "one"; food: string } | { kind: "queue"; foods: string[]; at: number; done: number };

const ONE_DAY_MS = 86_400_000;

export function Pantry() {
  const lang = useLang();
  const [day, setDay] = useState(isoDate(new Date()));
  const tomorrow = useRef(isoDate(new Date(Date.now() + ONE_DAY_MS))).current;
  const data = useResource<Screen>(`/api/pantry?day=${day}&lang=${lang}`);
  const [view, setView] = useState<View>({ kind: "list" });
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => { window.scrollTo(0, 0); }, [view.kind]);

  const finish = (done: number) => { setView({ kind: "list" }); setNotice(t("all_done", { n: done })); data.refresh(); };
  const saved = (leftText: string, food: string) => {
    if (view.kind === "queue") {
      const done = view.done + 1;
      return view.at + 1 >= view.foods.length ? finish(done) : setView({ ...view, at: view.at + 1, done });
    }
    setView({ kind: "list" });
    setNotice(t("saved_check", { food, left: leftText }));
    data.refresh();
  };
  const skip = () => view.kind === "queue" && (view.at + 1 >= view.foods.length ? finish(view.done) : setView({ ...view, at: view.at + 1 }));

  return (
    <>
      <PageHeader title={t("title_pantry")} lead={t("pantry_purpose")} />
      {notice && <p className="notice" role="status">{notice}</p>}
      <Async resource={data} skeleton={<Skeleton rows={6} />}>
        {(screen) => {
          if (screen.empty) {
            return <EmptyBlock title={t("nothing_to_check")} body={t("nothing_to_check_body")}
                               action={<Link className="button button--primary" to="/bought">{t("log_purchase")}</Link>} />;
          }
          const current = view.kind === "list" ? null : screen.foods.find((f) => f.food === (view.kind === "one" ? view.food : view.foods[view.at]));
          return (
            <div className="stack">
              {view.kind === "list" || !current
                ? <List screen={screen} day={day} tomorrow={tomorrow} onDay={setDay}
                        onOne={(food) => { setNotice(null); setView({ kind: "one", food }); }}
                        onAll={() => { setNotice(null); setView({ kind: "queue", foods: screen.foods.map((f) => f.food), at: 0, done: 0 }); }} />
                : <Check view={view} food={current} day={day} onSaved={(left) => saved(left, current.food)}
                         onSkip={skip} onStop={() => setView({ kind: "list" })} />}
            </div>
          );
        }}
      </Async>
    </>
  );
}

function Check({ view, food, day, onSaved, onSkip, onStop }: { view: View; food: Food; day: string; onSaved: (left: string) => void; onSkip: () => void; onStop: () => void }) {
  return (
    <>
      {view.kind === "queue" && (
        <div>
          <progress className="state__progress" max={view.foods.length} value={view.at} aria-hidden="true" />
          <p className="hint">{t("progress", { i: view.at + 1, n: view.foods.length })}</p>
        </div>
      )}
      <PantryCard key={food.food} food={food} day={day} onSaved={onSaved} />
      <div className="actions">
        {view.kind === "queue" && <button className="button button--secondary" type="button" onClick={onSkip}>{t("skip_food")}</button>}
        <button className="button button--secondary" type="button" onClick={onStop}>{view.kind === "queue" ? t("stop_checking") : t("change_food")}</button>
      </div>
    </>
  );
}

function List({ screen, day, tomorrow, onDay, onOne, onAll }: { screen: Screen; day: string; tomorrow: string; onDay: (day: string) => void; onOne: (food: string) => void; onAll: () => void }) {
  const groups = new Map<string, Food[]>();
  for (const food of screen.foods) {
    const name = categoryLabel(food.category);
    groups.set(name, [...(groups.get(name) ?? []), food]);
  }
  return (
    <>
      <button className="button button--primary" type="button" onClick={onAll}>{t("check_everything", { n: screen.foods.length })}</button>
      <details className="more" open={day !== isoDate(new Date())}>
        <summary>{t("checked_another_day")}</summary>
        <div className="fields">
          <label className="field">{t("date")}
            <input type="date" value={day} max={tomorrow} onChange={(event) => onDay(event.target.value || isoDate(new Date()))} />
          </label>
        </div>
      </details>
      <section aria-labelledby="check-one">
        <h2 id="check-one">{t("check_one")}</h2>
        {[...groups].sort(([a], [b]) => a.localeCompare(b)).map(([name, foods]) => (
          <section key={name} aria-labelledby={`group-${name}`} className="group">
            <h3 id={`group-${name}`}>{name}</h3>
            <ul className="checks">
              {foods.map((food) => {
                const chip = chipFor(food.days_left);
                return (
                  <li className="check" key={food.food}>
                    <button className="choice" type="button" onClick={() => onOne(food.food)}>{food.food}</button>
                    <span className="check__amount">{food.expected_text}</span>
                    {food.expected > 0 && <span className={`pill pill--${chip.tone}`}>{chipText(chip)}</span>}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </section>
      <details className="more"><summary>{t("how_it_works")}</summary><p className="hint">{t("how_it_works_body")}</p></details>
    </>
  );
}
