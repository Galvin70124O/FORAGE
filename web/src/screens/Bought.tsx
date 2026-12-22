// I bought (BUILD_PLAN 2.6): tap a food, choose how much, save. Repeat the last purchase or last week in one tap.
// The API (GET /api/bought) runs src/kitchen.py; this screen words and lays out its answer.
import { useEffect, useState, type FormEvent } from "react";
import { useResource } from "../api/resource";
import { failureText, useWrite } from "../api/useWrite";
import type { components } from "../api/schema";
import { Async } from "../components/Async";
import { Skeleton } from "../components/Blocks";
import { PageHeader } from "../components/PageHeader";
import { isoDate, rupees, shortDate } from "../format";
import { t, useLang } from "../i18n";
import { Link } from "../router";
import { BillReader } from "./BoughtBill";
import { FoodForm } from "./BoughtForm";

type Data = components["schemas"]["BoughtScreen"];

export function Bought() {
  const lang = useLang();
  const data = useResource<Data>(`/api/bought?today=${isoDate(new Date())}&lang=${lang}`);
  const [food, setFood] = useState<string | null>(null);
  const [bill, setBill] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => { window.scrollTo(0, 0); }, [food, bill]); // the form opens at the top of the page, not where the tile was
  const choose = (name: string | null) => { setFood(name); setNotice(null); };
  const done = (message: string) => { setNotice(message); setFood(null); setBill(false); data.refresh(); };
  const openBill = () => { setBill(true); setNotice(null); };
  const closeBill = () => { setBill(false); data.refresh(); }; // some of its rows may be saved
  return (
    <>
      <PageHeader title={t("title_bought")} lead={t("bought_purpose")} />
      {notice && <p className="notice" role="status">{notice}</p>}
      {/* The bill stands outside Async: this screen loading again (a change of language) must not throw away its rows. */}
      {bill ? <BillReader onDone={done} onClose={closeBill} /> : (
        <Async resource={data} skeleton={<Skeleton rows={6} />}>
          {(screen) => food === null
            ? <Picker data={screen} onFood={choose} onDone={done} onBill={openBill} />
            : <FoodForm key={food} food={food} onDone={done} onChange={() => choose(null)} />}
        </Async>
      )}
    </>
  );
}

function Picker({ data, onFood, onDone, onBill }: { data: Data; onFood: (food: string) => void; onDone: (message: string) => void; onBill: () => void }) {
  const [typed, setTyped] = useState("");
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { pending, send } = useWrite();

  async function repeat(which: "last" | "week") {
    const outcome = await send<{ added: number }>("POST", "/api/bought/repeat", { which, date: isoDate(new Date()) });
    if (outcome === null) return;
    if (outcome.kind !== "ok") return setProblem(failureText(outcome));
    onDone(which === "last" && data.repeat_last
      ? t("saved_purchase", { food: data.repeat_last.food, amount: data.repeat_last.amount, price: "" })
      : t("saved_many", { n: outcome.data.added }));
  }
  const search = (event: FormEvent) => { event.preventDefault(); if (typed.trim()) onFood(typed.trim()); };
  const weekCount = data.repeat_week.length;

  return (
    <div className="stack">
      {problem && <p className="error" role="alert">{problem}</p>}
      {(data.repeat_last || weekCount > 0) && (
        <div className="actions">
          {data.repeat_last && (
            <button className="button button--secondary" type="button" disabled={pending} onClick={() => void repeat("last")}>
              {t("repeat_last", { food: data.repeat_last.food, amount: data.repeat_last.amount })}
            </button>
          )}
          {weekCount > 0 && (
            <button className="button button--secondary" type="button" disabled={pending} onClick={() => setAsking(true)}>{t("repeat_week", { n: weekCount })}</button>
          )}
        </div>
      )}
      {asking && (
        <div className="card confirm" role="group" aria-label={t("repeat_week_title")}>
          <h2>{t("repeat_week_title")}</h2>
          <p>{t("repeat_week_body", { n: weekCount })}</p>
          <ul>{data.repeat_week.map((item, i) => <li key={i}>{item.food}: {item.amount}</li>)}</ul>
          <div className="actions">
            <button className="button button--primary" type="button" disabled={pending} onClick={() => void repeat("week")}>{t("add_them")}</button>
            <button className="button button--secondary" type="button" onClick={() => setAsking(false)}>{t("cancel")}</button>
          </div>
        </div>
      )}
      <section aria-labelledby="usual">
        <h2 id="usual">{t(data.recent.length > 0 ? "your_foods" : "starter_foods")}</h2>
        <ul className="tiles" aria-labelledby="usual">
          {data.tiles.map((name) => <li key={name}><button className="choice" type="button" title={name} onClick={() => onFood(name)}><span className="choice__text">{name}</span></button></li>)}
        </ul>
      </section>
      <form onSubmit={search} className="form">
        <label className="field">{t("search_food")}
          <input list="food-names" value={typed} maxLength={120} placeholder={t("search_placeholder")} autoComplete="off" autoCapitalize="words"
                 onChange={(event) => setTyped(event.target.value)} />
        </label>
        <datalist id="food-names">{data.names.map((name) => <option key={name} value={name} />)}</datalist>
        <button className="button button--secondary" type="submit" disabled={typed.trim() === ""}>{t("use_food")}</button>
      </form>
      <button className="button button--secondary" type="button" onClick={onBill}>{t("bill_area")}</button>
      <Recent rows={data.recent} />
    </div>
  );
}

function Recent({ rows }: { rows: Data["recent"] }) {
  const lang = useLang();
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="recent">
      <h2 id="recent">{t("recent")}</h2>
      <ul className="recent" aria-labelledby="recent">
        {rows.map((row) => (
          <li key={row.id}>
            <span className="recent__food">{row.food}</span>
            <span className="recent__amount">{row.amount}</span>
            <span className="recent__meta">{shortDate(row.date, lang)}{row.price !== null && ` · ${rupees(row.price)}`}</span>
          </li>
        ))}
      </ul>
      <Link className="button button--tertiary" to="/data">{t("edit_on_my_data")}</Link>
    </section>
  );
}
