// Shopping (BUILD_PLAN 2.8): what to buy this week in everyday amounts, tick items off, share the list on WhatsApp.
// The API (GET /api/shopping) runs src/pantry.py and src/kitchen.py; ticking and sharing happen on this device.
import { useState } from "react";
import { useResource } from "../api/resource";
import type { components } from "../api/schema";
import { Async } from "../components/Async";
import { EmptyBlock, Skeleton } from "../components/Blocks";
import { PageHeader } from "../components/PageHeader";
import { isoDate } from "../format";
import { t, useLang } from "../i18n";
import { Link } from "../router";
import { useMarks } from "./shoppingMarks";

type List = components["schemas"]["ShoppingList"];
type Buy = components["schemas"]["Buy"];

const COPIED_FOR_MS = 2000;

/** The text of the list, as src/kitchen.py share_text writes it: a title, then "- food: amount" per line. */
export const shareText = (items: Buy[]): string => [t("share_title"), ...items.map(({ food, amount }) => `- ${food}: ${amount}`)].join("\n");
export const whatsappLink = (text: string): string => "https://wa.me/?text=" + encodeURIComponent(text);

export function Shopping() {
  const lang = useLang();
  const day = isoDate(new Date());
  const list = useResource<List>(`/api/shopping?today=${day}&lang=${lang}`);
  return (
    <>
      <PageHeader title={t("title_shopping")} lead={t("shop_purpose")} />
      <Async resource={list} skeleton={<Skeleton rows={6} />}>{(data) => <Body data={data} day={day} />}</Async>
    </>
  );
}

function Body({ data, day }: { data: List; day: string }) {
  if (data.empty) {
    return <EmptyBlock title={t("start_title")} body={t("start_body")} action={<Link className="button button--primary" to="/bought">{t("log_purchase")}</Link>} />;
  }
  if (!data.shown) {
    return <EmptyBlock title={t("title_shopping")} body={t("list_after_check")} action={<Link className="button button--primary" to="/pantry">{t("do_pantry_check")}</Link>} />;
  }
  return <Items data={data} day={day} />;
}

function Items({ data, day }: { data: List; day: string }) {
  const { marks, toggle, clear } = useMarks(day);
  const visible = data.items.filter((item) => !marks.cleared.includes(item.food));
  const ticked = visible.filter((item) => marks.ticked.includes(item.food)).map((item) => item.food);
  const allCleared = data.items.length > 0 && visible.length === 0;
  return (
    <div className="stack">
      <section aria-labelledby="buy">
        <h2 id="buy">{t("buy_these")}</h2>
        {visible.length === 0 ? <p className="lead">{t(allCleared ? "list_cleared" : "nothing_to_buy")}</p> : (
          <ul className="shop" aria-labelledby="buy">
            {visible.map(({ food, amount }) => (
              <li key={food}>
                <label className="shop__row">
                  <input type="checkbox" checked={marks.ticked.includes(food)} onChange={() => toggle(food)} />
                  <span className="shop__name">{food}</span>
                  <span className="shop__amount">{amount}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
        {ticked.length > 0 && <button className="button button--secondary" type="button" onClick={() => clear(ticked)}>{t("clear_ticked", { n: ticked.length })}</button>}
        <p className="hint">{t("list_note")}</p>
        {data.weeks_to_go !== null && <p className="hint">{t("smarter_after", { weeks: data.weeks_to_go, s: data.weeks_to_go === 1 ? "" : "s" })}</p>}
      </section>
      {data.enough.length > 0 && (
        <details className="more">
          <summary>{t("skip_these")} ({data.enough.length})</summary>
          <ul className="skip">{data.enough.map(({ food }) => <li key={food}>{t("enough_skip", { food })}</li>)}</ul>
        </details>
      )}
      {visible.length > 0 && <Share items={visible} />}
    </div>
  );
}

function Share({ items }: { items: Buy[] }) {
  const [copied, setCopied] = useState(false);
  const text = shareText(items);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), COPIED_FOR_MS);
    } catch {
      setCopied(false); // no clipboard (an old browser, or permission refused): the text above can still be selected
    }
  }
  return (
    <section aria-labelledby="share">
      <h2 id="share">{t("share_list")}</h2>
      <p className="hint">{t("share_help_app")}</p>
      <pre className="sharetext" data-testid="share-text">{text}</pre>
      <div className="actions">
        <button className="button button--secondary" type="button" onClick={() => void copy()}>{copied ? t("list_copied") : t("copy_list")}</button>
        <a className="button button--primary" href={whatsappLink(text)} target="_blank" rel="noopener noreferrer">{t("send_whatsapp")}</a>
      </div>
    </section>
  );
}
