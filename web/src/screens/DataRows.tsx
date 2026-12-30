// My data's lists (BUILD_PLAN 2.9): purchases or pantry checks, newest first, each row with Change and Delete.
import { useEffect, useState, type FormEvent } from "react";
import { failureText, useWrite } from "../api/useWrite";
import { Picture } from "../food/Picture";
import { isoDate, rupees, shortDate, unitLabel } from "../format";
import { t, useLang, type Key } from "../i18n";
import { UNITS } from "./BoughtForm";

export type Kind = "purchases" | "checks";
/** A row as GET /api/purchases or /api/checks gives it: which of the amounts are there depends on the kind. */
export interface Row {
  id: number; date: string; food: string; category: string | null; unit: string | null; shelf_life_days: number | null;
  quantity?: number; total_price?: number | null; remaining?: number; wasted?: number;
}

export const PAGE = 50;
const amount = (n: number): string => String(Math.round(n * 100) / 100);
const withUnit = (n: number, unit: string | null): string => `${amount(n)} ${unitLabel(unit)}`.trim();

export function newestFirst(rows: Row[]): Row[] {
  return [...rows].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
}

function Details({ kind, row }: { kind: Kind; row: Row }) {
  const lang = useLang();
  const parts = [shortDate(row.date, lang)];
  if (kind === "purchases") {
    parts.push(withUnit(row.quantity ?? 0, row.unit));
    if (row.total_price != null) parts.push(rupees(row.total_price));
  } else {
    parts.push(t("check_left", { amount: withUnit(row.remaining ?? 0, row.unit) }));
    if (row.wasted) parts.push(t("check_wasted", { amount: withUnit(row.wasted, row.unit) }));
  }
  return <span className="datarow__meta">{parts.join(" · ")}</span>;
}

type FieldKey = "quantity" | "unit" | "total_price" | "date" | "remaining" | "wasted";
interface Field { key: FieldKey; label: Key; clearable: boolean }
const FIELDS: Record<Kind, Field[]> = {
  purchases: [
    { key: "quantity", label: "quantity_label", clearable: false }, { key: "unit", label: "unit", clearable: true },
    { key: "total_price", label: "paid_label", clearable: true }, { key: "date", label: "date", clearable: false }],
  checks: [{ key: "remaining", label: "left_label", clearable: false }, { key: "wasted", label: "thrown_away", clearable: false }],
};
const EARLIEST_DAY = "2000-01-01"; // the API's limit

/** Why a purchase can't have this day (YYYY-MM-DD sorts as text), or null. Today is the phone's, asked when it is needed. */
const dayProblem = (day: string): Key | null => (day > isoDate(new Date()) ? "future_date" : day < EARLIEST_DAY ? "too_old" : null);

/** The list to choose from, with what is there now first if it is not one of them, so opening a form changes nothing. */
export const offered = (list: string[], now: string): string[] => (list.includes(now) ? list : [now, ...list]);

/** A half-typed number ("1e", "-") reads as empty, which would clear the value: the browser points at it instead. */
export function halfTyped(form: HTMLFormElement): boolean {
  const field = [...form.querySelectorAll("input")].find((input) => input.validity.badInput);
  field?.reportValidity();
  return field !== undefined;
}

function Control({ name, value, start, onChange }: { name: FieldKey; value: string; start: string; onChange: (value: string) => void }) {
  if (name === "unit") return (
    <select value={value} onChange={(event) => onChange(event.target.value)}>
      {offered(UNITS, start).map((unit) => <option key={unit} value={unit}>{unitLabel(unit)}</option>)}
    </select>
  );
  if (name === "date") return <input type="date" required max={isoDate(new Date())} value={value} onChange={(event) => onChange(event.target.value)} />;
  return <input type="number" inputMode="decimal" step="any" min="0" value={value} onChange={(event) => onChange(event.target.value)} />;
}

const read = (key: FieldKey, text: string): string | number | null => (text === "" ? null : key === "unit" || key === "date" ? text : Number(text));

function EditForm({ kind, row, onSaved, onCancel }: { kind: Kind; row: Row; onSaved: () => void; onCancel: () => void }) {
  const write = useWrite();
  const fields = FIELDS[kind];
  // As it was when the form opened: a list refreshed meanwhile must not make an old value look like a change.
  const [start] = useState<Record<string, string>>(() => Object.fromEntries(fields.map(({ key }) => [key, String(row[key] ?? "")])));
  const [values, setValues] = useState(start);
  const [error, setError] = useState<string | null>(null);

  const changes: Record<string, string | number | null> = {};
  for (const { key } of fields) {
    const next = read(key, values[key]);
    if (next !== read(key, start[key])) changes[key] = next;
  }
  const valid = fields.every(({ key, clearable }) => {
    const next = read(key, values[key]);
    if (next === null) return clearable;
    return typeof next === "string" || (Number.isFinite(next) && (key === "quantity" ? next > 0 : next >= 0));
  });

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (halfTyped(event.currentTarget)) return;
    const problem = "date" in changes ? dayProblem(values.date) : null; // a day it already had is not asked about
    if (problem) return setError(t(problem));
    const outcome = await write.send("PATCH", `/api/${kind}/${row.id}`, changes);
    if (!outcome) return;
    if (outcome.kind === "ok") onSaved();
    else setError(failureText(outcome));
  };

  return (
    <form className="form datarow__form" noValidate onSubmit={(event) => void save(event)}>
      <div className="fields">
        {fields.map(({ key, label }) => (
          <label className="field" key={key}>{t(label)}
            <Control name={key} value={values[key]} start={start[key]} onChange={(value) => setValues({ ...values, [key]: value })} />
          </label>
        ))}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button className="button button--primary" type="submit" disabled={write.pending || !valid || Object.keys(changes).length === 0}>{t("save")}</button>
        <button className="button button--secondary" type="button" onClick={onCancel}>{t("cancel")}</button>
      </div>
    </form>
  );
}

export const changeButtonId = (row: number): string => `change-${row}`;

/** Which row's form is open. Closing it gives the focus back to that row's Change button, and `isLast` keeps the row on
 *  screen when its new name or day sorts it past the end of the page. */
export function useRowEditor() {
  const [last, setLast] = useState<{ row: number; open: boolean } | null>(null);
  useEffect(() => { if (last && !last.open) document.getElementById(changeButtonId(last.row))?.focus(); }, [last]);
  return {
    isOpen: (row: number) => last?.row === row && last.open,
    isLast: (row: number) => last?.row === row,
    toggle: (row: number) => setLast((now) => ({ row, open: !(now?.row === row && now.open) })),
    // a slow save may come back when another row's form is open: that one stays
    close: (row: number) => setLast((now) => (now?.row === row && now.open ? { row, open: false } : now)),
  };
}

interface Props {
  kind: Kind; rows: Row[]; busy: boolean;
  onDelete: (row: Row) => void; onSaved: () => void;
}

export function DataRows({ kind, rows, busy, onDelete, onSaved }: Props) {
  const lang = useLang();
  const [shown, setShown] = useState(PAGE);
  const editor = useRowEditor();
  if (rows.length === 0) return <p className="muted">{t("no_entries")}</p>;
  const sorted = newestFirst(rows);
  return (
    <>
      <ul className="datarows" aria-label={t(kind === "purchases" ? "purchases" : "pantry_checks")}>
        {sorted.filter((row, i) => i < shown || editor.isLast(row.id)).map((row) => {
          const name = { food: row.food, date: shortDate(row.date, lang) };
          return (
            <li className="datarow" key={row.id}>
              <Picture food={row.food} category={row.category} />
              <span className="datarow__food">{row.food}</span>
              <Details kind={kind} row={row} />
              <span className="datarow__actions">
                <button className="button button--tertiary" type="button" id={changeButtonId(row.id)} aria-label={t("change_row_label", name)} onClick={() => editor.toggle(row.id)}>{t("change")}</button>
                <button className="button button--tertiary button--delete" type="button" aria-label={t("delete_row_label", name)} disabled={busy} onClick={() => onDelete(row)}>{t("delete")}</button>
              </span>
              {editor.isOpen(row.id) && <EditForm kind={kind} row={row} onCancel={() => editor.close(row.id)} onSaved={() => { editor.close(row.id); onSaved(); }} />}
            </li>
          );
        })}
      </ul>
      {sorted.length > shown && <button className="button button--secondary" type="button" onClick={() => setShown(shown + PAGE)}>{t("show_more")}</button>}
    </>
  );
}

