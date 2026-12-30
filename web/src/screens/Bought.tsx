// I bought: scan a bill, or tap a food and say how much. Repeat the last purchase or last week in one tap. On a laptop the
// foods stay on the left; the right holds the shopping list until a food is picked, then its amount. The API
// (GET /api/bought) runs src/kitchen.py.
import { ChevronRight } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useResource, type Status } from "../api/resource";
import { failureText, useWrite } from "../api/useWrite";
import type { components } from "../api/schema";
import { Async } from "../components/Async";
import { Skeleton } from "../components/Blocks";
import { Columns } from "../components/Columns";
import { PageHeader } from "../components/PageHeader";
import { ShopList } from "../components/ShopList";
import { Extra, Picture } from "../food/Picture";
import { isoDate, rupees, shortDate } from "../format";
import { t, useLang } from "../i18n";
import { Link } from "../router";
import { useWide } from "../shell/useWide";
import { BillReader } from "./BoughtBill";
import { FoodForm } from "./BoughtForm";

type Data = components["schemas"]["BoughtScreen"];
type List = components["schemas"]["ShoppingList"];

/** An empty shelf on Home opens one food here: /bought?food=Milk. */
const firstFood = () => new URLSearchParams(window.location.search).get("food");

export function Bought() {
  const lang = useLang();
  const wide = useWide();
  const day = isoDate(new Date());
  const data = useResource<Data>(`/api/bought?today=${day}&lang=${lang}`);
  const list = useResource<List>(wide ? `/api/shopping?today=${day}&lang=${lang}` : null); // a phone has no room for it
  const [food, setFood] = useState<string | null>(firstFood);
  const [bill, setBill] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeAt = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (!wide || bill) window.scrollTo(0, 0); }, [food, bill, wide]); // what opens starts at the top of the page
  useEffect(() => { if (notice) noticeAt.current?.focus({ preventScroll: true }); }, [notice]); // the form that had the focus is gone
  const choose = (name: string | null) => { setFood(name); setNotice(null); };
  const reload = () => { data.refresh(); list.refresh(); };
  const done = (message: string) => { setNotice(message); setFood(null); setBill(false); reload(); };
  const openBill = () => { setBill(true); setNotice(null); };
  const closeBill = () => { setBill(false); reload(); }; // some of its rows may be saved

  // The bill stands outside Async: this screen loading again (a change of language) must not throw away its rows.
  if (bill) return <div className="page"><h1 className="hidden">{t("title_bought")}</h1><BillReader onDone={done} onClose={closeBill} /></div>;

  const said = notice && <p className="notice" role="status" tabIndex={-1} ref={noticeAt}>{notice}</p>;
  const form = food !== null && <FoodForm key={food} food={food} onDone={done} onChange={() => choose(null)} />;
  return (
    <Columns label={t(form ? "how_much" : "title_shopping")} inHand={form && t("title_bought")}
             side={form || <div className="stack">{said}<ToBuy list={list.status} day={day} /></div>}>
      <PageHeader title={t("title_bought")} />
      <Async resource={data} skeleton={<Skeleton rows={6} />}>
        {(screen) => <div className="stack">{!wide && said}<Picker data={screen} current={food} onFood={choose} onDone={done} onBill={openBill} /></div>}
      </Async>
    </Columns>
  );
}

/** The laptop's right side before a food is picked. The list is a help here, not the task: without it, what to do in words. */
function ToBuy({ list, day }: { list: Status<List>; day: string }) {
  if (list.state === "loading" || list.state === "waking") return <Skeleton rows={6} />;
  return list.state === "ok" && (list.data.shown || (list.data.own ?? []).length > 0) ? <ShopList data={list.data} day={day} /> : <p>{t("pick_to_add")}</p>;
}

interface PickerProps { data: Data; current: string | null; onFood: (food: string) => void; onDone: (message: string) => void; onBill: () => void }

function Picker({ data, current, onFood, onDone, onBill }: PickerProps) {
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
  const search = (event: FormEvent) => { event.preventDefault(); if (typed.trim()) { onFood(typed.trim()); setTyped(""); } };
  const weekCount = data.repeat_week.length;

  return (
    <>
      {problem && <p className="error" role="alert">{problem}</p>}
      <div className="quick">
        <button className="scan" type="button" onClick={onBill}>
          <Extra name="bill" />
          <span className="scan__text"><b>{t("scan_bill")}</b> {t("scan_hint")}</span>
          <ChevronRight size={24} aria-hidden="true" />
        </button>
        {data.repeat_last && (
          <button className="button button--secondary" type="button" disabled={pending} onClick={() => void repeat("last")}>
            {t("repeat_last", { food: data.repeat_last.food, amount: data.repeat_last.amount })}
          </button>
        )}
        {weekCount > 0 && (
          <button className="button button--secondary" type="button" disabled={pending} onClick={() => setAsking(true)}>{t("repeat_week", { n: weekCount })}</button>
        )}
      </div>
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
          {data.tiles.map((name) => (
            <li key={name}>
              <button className="tile" type="button" title={name} aria-current={name === current ? "true" : undefined} onClick={() => onFood(name)}>
                <Picture food={name} category={data.categories?.[name]} />
                <span className="tile__name">{name}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <form onSubmit={search} className="find">
        <label className="field">{t("search_food")}
          <input list="food-names" value={typed} maxLength={120} placeholder={t("search_placeholder")} autoComplete="off" autoCapitalize="words"
                 onChange={(event) => setTyped(event.target.value)} />
        </label>
        <datalist id="food-names">{data.names.map((name) => <option key={name} value={name} />)}</datalist>
        <button className="button button--secondary" type="submit" disabled={typed.trim() === ""}>{t("use_food")}</button>
      </form>
      <Recent rows={data.recent} categories={data.categories} />
    </>
  );
}

function Recent({ rows, categories }: { rows: Data["recent"]; categories?: Data["categories"] }) {
  const lang = useLang();
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="recent">
      <h2 id="recent">{t("recent")}</h2>
      <ul className="recent" aria-labelledby="recent">
        {rows.map((row) => (
          <li key={row.id}>
            <Picture food={row.food} category={categories?.[row.food]} />
            <span><b>{row.food}</b><span className="muted">{row.amount} · {shortDate(row.date, lang)}</span></span>
            {row.price !== null && <span className="num">{rupees(row.price)}</span>}
          </li>
        ))}
      </ul>
      <Link className="button button--tertiary" to="/data">{t("edit_on_my_data")}</Link>
    </section>
  );
}
