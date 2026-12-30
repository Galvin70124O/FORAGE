// Add from a shopping bill (BUILD_PLAN 3.2 and 3.3). A photo is shrunk to 1800 px here and read by POST /api/bills/read;
// pasted text is read by /api/bills/parse. The person checks and corrects every row, and only the rows they keep are
// saved, one POST /api/purchases each. A row that saved is never sent again: a double tap, or Save after a save that
// failed half way, sends only the rows still missing. A row whose reply was lost is sent again under the same key, and
// the API saves a key once. The whole bill has one date: the one read from it, or today, for the person to check.
import { useEffect, useRef, useState } from "react";
import { call, unclear } from "../api/outcome";
import { failureText, useWrite } from "../api/useWrite";
import type { components } from "../api/schema";
import { Choice } from "../components/Choice";
import { Picture } from "../food/Picture";
import { isoDate, shortDate, unitLabel } from "../format";
import { t, useLang, type Key } from "../i18n";
import { useSession } from "../session";
import { base64Of, shrink } from "./billPhoto";
import { dayProblem, EARLIEST_DAY, UNITS } from "./BoughtForm";

type Reading = components["schemas"]["BillReading"];
type Rows = components["schemas"]["BillRows"];
interface Row { food: string; category?: string | null; quantity: string; unit: string; price: string; keep: boolean }
/** "saving" while rows are sent; "kept" for good once one is, or may be, saved: a new reading would forget which. */
type Lock = "none" | "saving" | "kept";
/** The whole bill's date and where it came from; `sure`: the person ticked that a date long ago is right. */
interface Day { value: string; from: "read" | "today" | "typed"; sure: boolean }
type Failure = Exclude<Awaited<ReturnType<typeof call>>, { kind: "ok" }>;

const MAX_AMOUNT = 100_000; // the API's limits, so a typo is caught before the request
const MAX_PRICE = 10_000_000;
const ONE_DAY_MS = 86_400_000;
const OLD_DAYS = 60; // a bill older than this is more often a misread date than a late entry
const REFUSALS: Record<string, Key> = {
  image_too_large: "image_too_large", image_unreadable: "image_unreadable", unsupported_image: "image_unreadable",
  bad_image: "image_unreadable", ocr_too_slow: "ocr_too_slow", ocr_unavailable: "ocr_unavailable", busy: "bill_busy",
  too_many_reads: "too_many_reads",
};

const why = (outcome: Failure) => (outcome.kind === "error" && REFUSALS[outcome.code] ? t(REFUSALS[outcome.code]) : failureText(outcome));
const editable = (rows: Rows["rows"]): Row[] => rows.map((row) => ({
  food: row.food, category: row.category, quantity: String(row.quantity), unit: UNITS.includes(row.unit) ? row.unit : "unit",
  price: row.total_price > 0 ? String(row.total_price) : "", keep: true,
}));
const valid = (row: Row) => {
  const quantity = Number(row.quantity);
  const price = row.price.trim() === "" ? 0 : Number(row.price);
  return row.food.trim() !== "" && quantity > 0 && quantity <= MAX_AMOUNT && price >= 0 && price <= MAX_PRICE;
};

const daysAgo = (day: string) => (Date.parse(isoDate(new Date())) - Date.parse(day)) / ONE_DAY_MS; // both are midnight UTC
const longAgo = (day: string) => dayProblem(day) === null && daysAgo(day) > OLD_DAYS;

export function BillReader({ onDone, onClose }: { onDone: (message: string) => void; onClose: () => void }) {
  const [mode, setMode] = useState<"photo" | "text">("photo");
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [text, setText] = useState("");
  const [reading, setReading] = useState<{ rows: Row[]; skipped: string[]; warnings: string[] } | null>(null);
  const [day, setDay] = useState<Day | null>(null); // kept here: a new reading draws the rows below anew
  const lastRead = useRef<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [lock, setLock] = useState<Lock>("none");
  const { pending, send } = useWrite();
  const working = pending || opening; // new rows are on their way, so the rows on screen can't be saved
  const closed = working || lock !== "none";
  const alert = useRef<HTMLParagraphElement>(null);
  const status = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { title.current?.focus({ preventScroll: true }); }, []); // the button that opened this is gone
  useEffect(() => {
    if (!photo) return undefined;
    return () => URL.revokeObjectURL(photo.url);
  }, [photo]);
  // The wait message and a refusal appear under the photo, which can be below the fold on a phone: bring them up.
  useEffect(() => {
    if (problem) alert.current?.scrollIntoView?.({ block: "center" });
  }, [problem]);
  useEffect(() => {
    if (pending) status.current?.scrollIntoView?.({ block: "center" });
  }, [pending]);

  async function choose(file: File | undefined) {
    setProblem(null);
    if (!file) return;
    setOpening(true);
    try {
      const blob = await shrink(file);
      setPhoto({ blob, url: URL.createObjectURL(blob) });
      setReading(null);
      setDay(null); // another bill, another date
      lastRead.current = null;
    } catch {
      setProblem(t("image_unreadable"));
    }
    setOpening(false);
  }

  async function readPhoto() {
    if (!photo) return;
    setProblem(null);
    setOpening(true); // from the tap, not from the request: a save started in between would be lost
    const image = await base64Of(photo.blob).catch(() => null);
    setOpening(false);
    if (image === null) return setProblem(t("image_unreadable"));
    const outcome = await send<Reading>("POST", "/api/bills/read", { image });
    if (outcome === null) return;
    if (outcome.kind !== "ok") return setProblem(why(outcome));
    setText(outcome.data.text);
    show(outcome.data, outcome.data.warnings);
  }

  async function readText() {
    setProblem(null);
    if (text.trim() === "") return setProblem(t("paste_first"));
    const outcome = await send<Rows>("POST", "/api/bills/parse", { text });
    if (outcome === null) return;
    if (outcome.kind !== "ok") return setProblem(why(outcome));
    show(outcome.data, reading?.warnings ?? []);
  }

  function show(rows: Rows, warnings: string[]) {
    const read = rows.date && dayProblem(rows.date) === null ? rows.date : null; // an older API sends no date
    if (read && read !== lastRead.current) {
      lastRead.current = read;
      setDay({ value: read, from: "read", sure: false });
    } else { // no date, or the one the person may have corrected since: what is there stays
      const known = lastRead.current;
      setDay((now) => (now?.value ? now : { value: known ?? isoDate(new Date()), from: known ? "read" : "today", sure: false }));
    }
    setReading({ rows: editable(rows.rows), skipped: rows.skipped, warnings });
  }
  const pick = (next: "photo" | "text") => { setMode(next); setProblem(null); };

  return (
    <section className="stack bill" aria-labelledby="bill-title">
      <div className="bill__head">
        <div className="page__title">
          <h2 className="check__food" id="bill-title" tabIndex={-1} ref={title}>{t("bill_area")}</h2>
          <button className="button button--tertiary" type="button" disabled={lock === "saving"} onClick={onClose}>{t("cancel")}</button>
        </div>
        <div className="choices" role="group" aria-label={t("bill_area")}>
          <Choice pressed={mode === "photo"} onClick={() => pick("photo")}>{t("scan_bill")}</Choice>
          <Choice pressed={mode === "text"} onClick={() => pick("text")}>{t("paste_text")}</Choice>
        </div>
      </div>
      {mode === "photo" ? (
        <fieldset className="form bill__source" disabled={closed}>
          <label className="field">{t("upload_photo")}
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => { void choose(event.target.files?.[0]); event.target.value = ""; }} />
          </label>
          {photo && <img className="bill__photo" src={photo.url} alt={t("bill_photo_alt")} />}
          {photo && <button className={`button ${reading ? "button--secondary" : "button--primary"}`} type="button"
                            onClick={() => void readPhoto()}>{t("read_bill_image")}</button>}
          {pending && (
            <div className="state" role="status" ref={status}>
              <p className="state__title">{t("reading_bill")}</p>
              <progress className="state__progress" aria-hidden="true" />
              <p className="state__meta">{t("reading_bill_wait")}</p>
            </div>
          )}
        </fieldset>
      ) : (
        <fieldset className="form bill__source" disabled={closed}>
          <label className="field">{t("paste_bill")}
            <textarea rows={6} value={text} maxLength={10_000} placeholder={"Milk 2 L 120\nEggs x12 84"} aria-describedby="bill-help"
                      onChange={(event) => setText(event.target.value)} />
            <span className="hint" id="bill-help">{t("bill_help")}</span>
          </label>
          <button className="button button--secondary" type="button" onClick={() => void readText()}>{t("read_text")}</button>
        </fieldset>
      )}
      {problem && <p className="error" role="alert" ref={alert}>{problem}</p>}
      {reading && day && (
        <Review key={JSON.stringify(reading.rows)} reading={reading} day={day} onDay={setDay} lock={lock} working={working} onLock={setLock} onDone={onDone}
                text={mode === "photo" && lock !== "kept" ? { value: text, set: setText, reread: () => void readText() } : null} />
      )}
    </section>
  );
}

interface BillDayProps { day: Day; onDay: (day: Day) => void; locked: boolean; refused: { reason: Key } | null }

/** The one date for every row. A refusal shows here and takes the person here: the rows can be a long way to scroll. */
function BillDay({ day, onDay, locked, refused }: BillDayProps) {
  const lang = useLang();
  const block = useRef<HTMLDivElement>(null);
  const note = day.from === "read" ? t("bill_day_read") : day.from === "today" ? t("bill_day_today") : null;
  const unsure = refused?.reason === "bill_day_confirm";
  useEffect(() => {
    if (!refused) return;
    block.current?.querySelector<HTMLInputElement>(unsure ? "[type=checkbox]" : "[type=date]")?.focus({ preventScroll: true });
    block.current?.scrollIntoView?.({ block: "center" });
  }, [refused, unsure]);
  return (
    <div className="bill__day" ref={block}>
      <label className="field">{t("bill_day")}
        <input type="date" value={day.value} min={EARLIEST_DAY} max={isoDate(new Date())} disabled={locked} aria-invalid={refused !== null && !unsure}
               aria-describedby={note ? "bill-day-note" : undefined} onChange={(event) => onDay({ value: event.target.value, from: "typed", sure: false })} />
      </label>
      {note && <p className="hint" id="bill-day-note">{note}</p>}
      {longAgo(day.value) && (
        <div className="notice">
          <p id="bill-day-old">{t("bill_day_old", { date: shortDate(day.value, lang), days: daysAgo(day.value) })}</p>
          <label className="bill__keep">
            <input type="checkbox" checked={day.sure} disabled={locked} aria-describedby="bill-day-old"
                   onChange={(event) => onDay({ ...day, sure: event.target.checked })} />
            {t("bill_day_old_yes")}
          </label>
        </div>
      )}
      {refused && <p className="error" role="alert">{t(refused.reason)}</p>}
    </div>
  );
}

interface ReviewProps {
  reading: { rows: Row[]; skipped: string[]; warnings: string[] };
  day: Day;
  onDay: (day: Day) => void;
  lock: Lock;
  text: { value: string; set: (text: string) => void; reread: () => void } | null;
  working: boolean; // the bill is being read again
  onLock: (lock: Lock) => void;
  onDone: (message: string) => void;
}

function Review({ reading, day, onDay, lock, text, working, onLock, onDone }: ReviewProps) {
  const { expire } = useSession();
  const [rows, setRows] = useState(reading.rows);
  const [keys] = useState(() => reading.rows.map(() => crypto.randomUUID()));
  const [saved, setSaved] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const maybeSaved = useRef(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [refused, setRefused] = useState<{ day: Day; reason: Key } | null>(null); // about that date only: a change clears it
  const busy = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  // A new reading takes the person to its rows, past the photo; a screen reader hears the heading.
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: "start" });
  }, []);
  const waiting = rows.flatMap((row, i) => (row.keep && !saved.includes(i) ? [i] : []));
  const edit = (i: number, change: Partial<Row>) => setRows((all) => all.map((row, at) => (at === i ? { ...row, ...change } : row)));

  async function save() {
    if (busy.current || waiting.length === 0) return;
    // Once a row may be saved the date is locked, so it isn't judged again: midnight could make it a day too old.
    const wrongDay = lock === "kept" ? null : dayProblem(day.value) ?? (longAgo(day.value) && !day.sure ? "bill_day_confirm" : null);
    if (wrongDay) {
      setProblem(null);
      return setRefused({ day, reason: wrongDay });
    }
    const wrong = waiting.find((i) => !valid(rows[i]));
    if (wrong !== undefined) return setProblem(t("bill_row_problem", { n: wrong + 1 }));
    busy.current = true;
    setSaving(true);
    onLock("saving");
    setProblem(null);
    const done = [...saved];
    const total = saved.length + waiting.length;
    for (const i of waiting) {
      const row = rows[i];
      const price = Number(row.price);
      const outcome = await call("POST", "/api/purchases", {
        date: day.value, food: row.food.trim(), quantity: Number(row.quantity), unit: row.unit, total_price: price > 0 ? price : null,
        key: keys[i],
      });
      if (outcome.kind !== "ok") {
        if (outcome.kind === "signed_out") expire();
        busy.current = false;
        setSaving(false);
        maybeSaved.current ||= done.length > 0 || unclear(outcome);
        onLock(maybeSaved.current ? "kept" : "none");
        return setProblem(t("saved_part", { done: done.length, n: total, reason: failureText(outcome) }));
      }
      done.push(i);
      setSaved([...done]);
    }
    onDone(t("saved_many", { n: done.length }));
  }

  return (
    <div className="stack">
      <h3 className="bill__heading" tabIndex={-1} ref={heading}>{t("check_rows")}</h3>
      {reading.warnings.includes("ocr_low_confidence") && <p className="notice">{t("ocr_low_confidence")} {t("ocr_tips")}</p>}
      {reading.skipped.length > 0 && <p className="hint">{t("not_read", { lines: reading.skipped.join("; ") })}</p>}
      {rows.length > 0 && <BillDay day={day} onDay={onDay} locked={lock !== "none"} refused={refused?.day === day ? refused : null} />}
      {rows.length === 0 ? <p>{t("nothing_recognised")}</p> : (
        <ul className="bill__rows">
          {rows.map((row, i) => {
            const locked = saved.includes(i) || saving;
            return (
              <li key={i}>
                <fieldset className="bill__row" disabled={locked}>
                  <legend className="bill__legend">
                    {t("bill_row", { n: i + 1 })}
                    {saved.includes(i) && <span className="bill__saved">{t("row_saved")}</span>}
                  </legend>
                  <label className="bill__keep">
                    <input type="checkbox" checked={row.keep} onChange={(event) => edit(i, { keep: event.target.checked })} />
                    {t("save_this_row")}
                  </label>
                  <Picture food={row.food} category={row.category} />
                  <label className="field bill__name">{t("food_label")}
                    <input value={row.food} maxLength={120} autoCapitalize="words" onChange={(event) => edit(i, { food: event.target.value })} />
                  </label>
                  <div className="fields">
                    <label className="field">{t("amount")}
                      <input type="number" inputMode="decimal" min={0} max={MAX_AMOUNT} step="any" value={row.quantity}
                             onChange={(event) => edit(i, { quantity: event.target.value })} />
                    </label>
                    <label className="field">{t("unit")}
                      <select value={row.unit} onChange={(event) => edit(i, { unit: event.target.value })}>
                        {UNITS.map((unit) => <option key={unit} value={unit}>{unitLabel(unit)}</option>)}
                      </select>
                    </label>
                    <label className="field">{t("price_label")}
                      <input type="number" inputMode="decimal" min={0} max={MAX_PRICE} step="any" value={row.price}
                             onChange={(event) => edit(i, { price: event.target.value })} />
                    </label>
                  </div>
                </fieldset>
              </li>
            );
          })}
        </ul>
      )}
      {problem && <p className="error" role="alert">{problem}</p>}
      {rows.length > 0 && (
        <button className="button button--primary button--wide" type="button" disabled={saving || working || waiting.length === 0} onClick={() => void save()}>
          {t("save_n", { n: waiting.length })}
        </button>
      )}
      {text && saved.length === 0 && (
        <details className="more">
          <summary>{t("check_text")}</summary>
          <div className="form">
            <label className="field">{t("check_text")}
              <textarea rows={8} value={text.value} maxLength={10_000} onChange={(event) => text.set(event.target.value)} />
            </label>
            <button className="button button--secondary" type="button" disabled={working || saving} onClick={text.reread}>{t("update_rows")}</button>
          </div>
        </details>
      )}
    </div>
  );
}
