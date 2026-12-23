// The list you hold in a shop: big ticks, what is in the basket sinks to the bottom, and one tap sends it on WhatsApp.
// It is the whole of Shopping on a phone and the right side of Home on a laptop. Ticks stay on this device.
import { useLayoutEffect, useRef, useState } from "react";
import type { components } from "../api/schema";
import { Picture } from "../food/Picture";
import { t } from "../i18n";
import { useMarks } from "../screens/shoppingMarks";

type List = components["schemas"]["ShoppingList"];
type Buy = components["schemas"]["Buy"];

const COPIED_FOR_MS = 2000;

/** The text of the list, as src/kitchen.py share_text writes it: a title, then "- food: amount" per line. */
export const shareText = (items: Buy[]): string => [t("share_title"), ...items.map(({ food, amount }) => `- ${food}: ${amount}`)].join("\n");
export const whatsappLink = (text: string): string => "https://wa.me/?text=" + encodeURIComponent(text);

export function ShopList({ data, day, heading: Heading = "h2" }: { data: List; day: string; heading?: "h1" | "h2" }) {
  const { marks, toggle, clear } = useMarks(day);
  const rows = useRef<HTMLUListElement>(null);
  const tapped = useRef<string | null>(null);
  const visible = data.items.filter((item) => !marks.cleared.includes(item.food));
  const isTicked = (item: Buy) => marks.ticked.includes(item.food);
  const ticked = visible.filter(isTicked);
  const ordered = [...visible.filter((item) => !isTicked(item)), ...ticked];

  useLayoutEffect(() => { // a row that sinks is moved in the page, which drops the keyboard's place on it: put it back
    if (tapped.current === null) return;
    const row = ordered.findIndex((item) => item.food === tapped.current);
    tapped.current = null;
    rows.current?.querySelectorAll("input")[row]?.focus({ preventScroll: true });
  });

  return (
    <section aria-labelledby="to-buy">
      <div className="shelf-head">
        <Heading id="to-buy">{t("title_shopping")}</Heading>
        {visible.length > 0 && <p className="muted num" aria-live="polite">{t("in_basket", { done: ticked.length, n: visible.length })}</p>}
      </div>
      {!data.shown ? <p>{t("list_after_check")}</p> : visible.length === 0 ? <p>{t(data.items.length > 0 ? "list_cleared" : "nothing_to_buy")}</p> : (
        <>
          <ul aria-labelledby="to-buy" ref={rows}>
            {ordered.map((item) => (
              <li key={item.food}>
                <label className="shop__row">
                  <input type="checkbox" checked={isTicked(item)} onChange={() => { tapped.current = item.food; toggle(item.food); }} />
                  <Picture food={item.food} category={item.category} />
                  <span className="shop__name">{item.food}</span>
                  <span className="shop__amount">{item.amount}</span>
                </label>
              </li>
            ))}
          </ul>
          {ticked.length > 0 && <button className="button button--tertiary" type="button" onClick={() => clear(ticked.map((item) => item.food))}>{t("clear_ticked", { n: ticked.length })}</button>}
          <Send text={shareText(visible)} />
        </>
      )}
    </section>
  );
}

function Send({ text }: { text: string }) {
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied("yes");
      setTimeout(() => setCopied((now) => (now === "yes" ? null : now)), COPIED_FOR_MS);
    } catch {
      setCopied("failed"); // no clipboard (an old browser, or permission refused): show the text to select by hand
    }
  }
  return (
    <>
      <div className="send">
        <a className="button button--primary" href={whatsappLink(text)} target="_blank" rel="noopener noreferrer">{t("send_whatsapp")}</a>
        <button className="button button--secondary" type="button" onClick={() => void copy()}>{copied === "yes" ? t("list_copied") : t("copy_list")}</button>
      </div>
      {copied === "failed" && (
        <>
          <p role="alert">{t("copy_failed")}</p>
          <pre className="sharetext" data-testid="share-text">{text}</pre>
        </>
      )}
    </>
  );
}
