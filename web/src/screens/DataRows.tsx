// My data's lists (BUILD_PLAN 2.9): purchases or pantry checks, newest first, each row with Change and Delete.
import { useState } from "react";
import { failureText, useWrite } from "../api/useWrite";
import { Picture } from "../food/Picture";
import { rupees, shortDate, unitLabel } from "../format";
import { t, useLang, type Key } from "../i18n";

export type Kind = "purchases" | "checks";
/** A row as GET /api/purchases or /api/checks gives it: which of the amounts are there depends on the kind. */
export interface Row {
  id: number; date: string; food: string; category: string | null; unit: string | null; shelf_life_days: number | null;
  quantity?: number; total_price?: number | null; remaining?: number; wasted?: number;
}

const PAGE = 50;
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

interface Field { key: "quantity" | "total_price" | "remaining" | "wasted"; label: Key; clearable: boolean }
const FIELDS: Record<Kind, Field[]> = {
  purchases: [{ key: "quantity", label: "quantity_label", clearable: false }, { key: "total_price", label: "paid_label", clearable: true }],
  checks: [{ key: "remaining", label: "left_label", clearable: false }, { key: "wasted", label: "thrown_away", clearable: false }],
};

function EditForm({ kind, row, onSaved, onCancel }: { kind: Kind; row: Row; onSaved: () => void; onCancel: () => void }) {
  const write = useWrite();
  const fields = FIELDS[kind];
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(fields.map(({ key }) => [key, row[key] == null ? "" : String(row[key])])));
  const [error, setError] = useState<string | null>(null);

  const parsed = (field: Field): number | null => (values[field.key] === "" ? null : Number(values[field.key]));
  const changes: Record<string, number | null> = {};
  for (const field of fields) {
    const next = parsed(field);
    if (next !== (row[field.key] ?? null)) changes[field.key] = next;
  }
  const valid = fields.every((field) => {
    const next = parsed(field);
    if (next === null) return field.clearable;
    return Number.isFinite(next) && (field.key === "quantity" ? next > 0 : next >= 0);
  });

  const save = async () => {
    setError(null);
    const outcome = await write.send("PATCH", `/api/${kind}/${row.id}`, changes);
    if (!outcome) return;
    if (outcome.kind === "ok") onSaved();
    else setError(failureText(outcome));
  };

  return (
    <form className="form datarow__form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <div className="fields">
        {fields.map((field) => (
          <label className="field" key={field.key}>{t(field.label)}
            <input type="number" inputMode="decimal" step="any" min="0" value={values[field.key]}
                   onChange={(event) => setValues({ ...values, [field.key]: event.target.value })} />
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

interface Props {
  kind: Kind; rows: Row[]; busy: boolean;
  onDelete: (row: Row) => void; onSaved: () => void;
}

export function DataRows({ kind, rows, busy, onDelete, onSaved }: Props) {
  const lang = useLang();
  const [shown, setShown] = useState(PAGE);
  const [editing, setEditing] = useState<number | null>(null);
  if (rows.length === 0) return <p className="muted">{t("no_entries")}</p>;
  const sorted = newestFirst(rows);
  return (
    <>
      <ul className="datarows" aria-label={t(kind === "purchases" ? "purchases" : "pantry_checks")}>
        {sorted.slice(0, shown).map((row) => {
          const name = { food: row.food, date: shortDate(row.date, lang) };
          return (
            <li className="datarow" key={row.id}>
              <Picture food={row.food} category={row.category} />
              <span className="datarow__food">{row.food}</span>
              <Details kind={kind} row={row} />
              <span className="datarow__actions">
                <button className="button button--tertiary" type="button" aria-label={t("change_row_label", name)} onClick={() => setEditing(editing === row.id ? null : row.id)}>{t("change")}</button>
                <button className="button button--tertiary button--delete" type="button" aria-label={t("delete_row_label", name)} disabled={busy} onClick={() => onDelete(row)}>{t("delete")}</button>
              </span>
              {editing === row.id && <EditForm kind={kind} row={row} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); onSaved(); }} />}
            </li>
          );
        })}
      </ul>
      {sorted.length > shown && <button className="button button--secondary" type="button" onClick={() => setShown(shown + PAGE)}>{t("show_more")}</button>}
    </>
  );
}

