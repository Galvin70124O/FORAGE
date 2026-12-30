// The list you hold in a shop: big ticks, what is in the basket sinks to the bottom, and one tap sends it on WhatsApp.
// It is the whole of Shopping on a phone and the right side of Home on a laptop. Ticks stay on this device. Your own
// items (salt, soap) stand after the worked-out ones and stay in the account until they are removed.
import { X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { Outcome } from "../api/outcome";
import { failureText } from "../api/useWrite";
import type { components } from "../api/schema";
import { Picture } from "../food/Picture";
import { t } from "../i18n";
import { nameKey, oneLine, useOwnItems } from "../screens/ownItems";
import { useMarks } from "../screens/shoppingMarks";

type List = components["schemas"]["ShoppingList"];
type Row = components["schemas"]["Item"] & { amount?: string }; // your own items have no amount

const COPIED_FOR_MS = 2000;
const MAX_OWN = 50; // src/store.py MAX_SHOP_ITEMS
const MAX_NAME = 60; // api/shopping.py MAX_ITEM_NAME

/** The text of the list, as src/kitchen.py share_text writes it: a title, then "- food: amount" per line. */
export const shareText = (items: Row[]): string => [t("share_title"), ...items.map(({ food, amount }) => (amount === undefined ? `- ${food}` : `- ${food}: ${amount}`))].join("\n");
export const whatsappLink = (text: string): string => "https://wa.me/?text=" + encodeURIComponent(text);

const why = (outcome: Exclude<Outcome<unknown>, { kind: "ok" }>): string => (outcome.kind === "error" && outcome.code === "shop_full" ? t("own_full", { n: MAX_OWN }) : failureText(outcome));

interface Props {
  data: List;
  day: string;
  heading?: "h1" | "h2";
  /** What to say before there is a worked-out list, where the screen says more than this sentence, or says it elsewhere. */
  notYet?: ReactNode;
}

/** The two kinds of item as one list, and what can be done to it. */
function useList(data: List, day: string) {
  const { marks, toggle, clear, forget } = useMarks(day);
  const { own, kept, busy, add, remove } = useOwnItems(data);
  const [problem, setProblem] = useState<string | null>(null);
  const visible: Row[] = [...data.items.filter((item) => !marks.cleared.includes(item.food)), ...own];
  const isTicked = (item: Row) => marks.ticked.includes(item.food);
  const ticked = visible.filter(isTicked);

  /** Did it go through? If so, a tick or a clear from earlier today was about the last one of that name. */
  function settle(foods: string[], outcome: Outcome<unknown> | null): boolean {
    if (outcome?.kind === "ok") forget(foods);
    else if (outcome) setProblem(why(outcome));
    return outcome?.kind === "ok";
  }
  async function addItem(food: string): Promise<boolean> {
    setProblem(null);
    const same = (item: Row) => nameKey(item.food) === nameKey(food);
    const there = visible.find(same);
    if (there) {
      setProblem(t("own_on_list", { food: there.food }));
      return false;
    }
    if (!data.items.some(same)) return settle([food], await add(food));
    forget([food]); // worked out, and cleared earlier today: it only has to come back
    return true;
  }
  async function removeItems(foods: string[]) {
    setProblem(null);
    settle(foods, await remove(foods));
  }
  function clearTicked() {
    if (busy) return; // the own ones could not go with the rest
    const mine = ticked.filter((item) => own.includes(item)).map((item) => item.food);
    clear(ticked.map((item) => item.food).filter((food) => !mine.includes(food)));
    if (mine.length > 0) void removeItems(mine);
  }
  return { own, kept, visible, ticked, isTicked, busy, problem, forgetProblem: () => setProblem(null), toggle, addItem, removeItems, clearTicked };
}

export function ShopList({ data, day, heading: Heading = "h2", notYet = <p>{t("list_after_check")}</p> }: Props) {
  const { own, kept, visible, ticked, isTicked, busy, problem, forgetProblem, toggle, addItem, removeItems, clearTicked } = useList(data, day);
  const ordered = [...visible.filter((item) => !isTicked(item)), ...ticked];
  const { head, rows, tapped } = useKeptPlace(ordered.map((item) => item.food));

  return (
    <section aria-labelledby="to-buy">
      <div className="shelf-head">
        <Heading id="to-buy" tabIndex={-1} ref={head}>{t("title_shopping")}</Heading>
        {visible.length > 0 && <p className="muted num" aria-live="polite">{t("in_basket", { done: ticked.length, n: visible.length })}</p>}
      </div>
      {!data.shown ? notYet : visible.length === 0 && <p>{t(data.items.length > 0 ? "list_cleared" : "nothing_to_buy")}</p>}
      {visible.length > 0 && (
        <ul aria-labelledby="to-buy" ref={rows}>
          {ordered.map((item) => (
            <ShopRow key={item.food} item={item} ticked={isTicked(item)} busy={busy} onTick={() => { tapped.current = item.food; toggle(item.food); }}
                     onRemove={own.includes(item) ? () => void removeItems([item.food]) : undefined} />
          ))}
        </ul>
      )}
      {ticked.length > 0 && <button className="button button--tertiary" type="button" aria-disabled={busy} onClick={clearTicked}>{t("clear_ticked", { n: ticked.length })}</button>}
      <AddItem kept={kept} busy={busy} problem={problem} onAdd={addItem} onType={forgetProblem} />
      {visible.length > 0 && <Send text={shareText(visible)} />}
    </section>
  );
}

/** A row that sinks is moved in the page and one that goes is taken out of it, and both drop the keyboard's place: put it
 *  back on the row that sank, or on the one now standing where the first of those that went was. */
function useKeptPlace(foods: string[]) {
  const head = useRef<HTMLHeadingElement>(null);
  const rows = useRef<HTMLUListElement>(null);
  const tapped = useRef<string | null>(null);
  const before = useRef(foods);
  useLayoutEffect(() => {
    const boxes = rows.current?.querySelectorAll("input") ?? [];
    const went = before.current.findIndex((food) => !foods.includes(food));
    const sank = tapped.current === null ? -1 : foods.indexOf(tapped.current);
    before.current = foods;
    tapped.current = null;
    if (sank >= 0) boxes[sank]?.focus({ preventScroll: true });
    else if (went >= 0 && document.activeElement === document.body) (boxes[Math.min(went, boxes.length - 1)] ?? head.current)?.focus({ preventScroll: true });
  });
  return { head, rows, tapped };
}

interface RowProps { item: Row; ticked: boolean; busy: boolean; onTick: () => void; onRemove?: () => void }

function ShopRow({ item: { food, category, amount }, ticked, busy, onTick, onRemove }: RowProps) {
  return (
    <li className={onRemove && "shop__own"}>
      <label className="shop__row">
        <input type="checkbox" checked={ticked} onChange={onTick} />
        <Picture food={food} category={category} />
        <span className="shop__name">{food}</span>
        {amount !== undefined && <span className="shop__amount">{amount}</span>}
      </label>
      {onRemove && ( // aria-disabled, not disabled: a disabled button drops the keyboard's place
        <button className="icon-button" type="button" aria-label={t("own_remove", { food })} aria-disabled={busy} onClick={onRemove}><X size={20} aria-hidden="true" /></button>
      )}
    </li>
  );
}

function Problem({ text }: { text: string | null }) {
  const alert = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (text) alert.current?.scrollIntoView?.({ block: "nearest" }); // the row that was tapped can be far above it
  }, [text]);
  return text && <p className="error" role="alert" ref={alert}>{text}</p>;
}

/** `onAdd` answers whether the name has been dealt with, so the field can be emptied. */
interface AddProps { kept: { draft: string }; busy: boolean; problem: string | null; onAdd: (food: string) => Promise<boolean>; onType: () => void }

function AddItem({ kept, busy, problem, onAdd, onType }: AddProps) {
  const [typed, setTyped] = useState(kept.draft); // turning a tablet or picking a food takes this field away and brings it back
  const type = (text: string) => { kept.draft = text; setTyped(text); };
  const field = useRef<HTMLInputElement>(null);
  const food = oneLine(typed);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (food === "") return;
    field.current?.focus(); // now, not after the answer: a phone keeps its keyboard open only for a tap
    if (await onAdd(food) && kept.draft === typed) type(""); // or the next name is typed already
  }
  return (
    <form className="find shop__add" onSubmit={(event) => void submit(event)}>
      <label className="field">{t("own_add")}
        <input value={typed} maxLength={MAX_NAME} autoComplete="off" autoCapitalize="words" enterKeyHint="done" aria-describedby="own-note" ref={field}
               onChange={(event) => { type(event.target.value); onType(); }} />
      </label>
      <button className="button button--secondary" type="submit" disabled={food === ""} aria-disabled={busy}>{t("own_add_button")}</button>
      <Problem text={problem} />
      <p className="hint" id="own-note">{t("own_note")}</p>
    </form>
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
