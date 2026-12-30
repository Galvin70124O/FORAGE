// My data (BUILD_PLAN 2.9): everything logged, with Change, Delete (and a 10-second Undo) and CSV in and out.
// The API is the routes in api/kitchen.py (rows) and api/data.py (files, restore).
import { useEffect, useState, type KeyboardEvent } from "react";
import { useResource } from "../api/resource";
import { failureText, useWrite } from "../api/useWrite";
import { Async } from "../components/Async";
import { EmptyBlock, Skeleton } from "../components/Blocks";
import { PageHeader } from "../components/PageHeader";
import { t } from "../i18n";
import { Link } from "../router";
import { DataFiles } from "./DataFiles";
import { DataRows, type Kind, type Row } from "./DataRows";
import { FoodRows } from "./FoodRows";

const UNDO_MS = 10_000;
type Tab = Kind | "foods" | "files";
const TABS: { tab: Tab; label: "purchases" | "pantry_checks" | "foods_tab" | "files_tab" }[] = [
  { tab: "purchases", label: "purchases" }, { tab: "checks", label: "pantry_checks" }, { tab: "foods", label: "foods_tab" }, { tab: "files", label: "files_tab" }];

export function MyData() {
  const lists = { purchases: useResource<Row[]>("/api/purchases"), checks: useResource<Row[]>("/api/checks") };
  const write = useWrite();
  const [tab, setTab] = useState<Tab>("purchases");
  const [undo, setUndo] = useState<{ kind: Kind; rows: Row[] } | null>(null);
  const [deleted, setDeleted] = useState<ReadonlySet<string>>(new Set()); // "kind:id" of rows deleted this visit
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), UNDO_MS); // each delete in a row starts the ten seconds again
    return () => clearTimeout(timer);
  }, [undo]);

  const remove = async (kind: Kind, row: Row) => {
    setError(null); setNotice(null);
    const outcome = await write.send("DELETE", `/api/${kind}/${row.id}`);
    if (!outcome) return;
    if (outcome.kind !== "ok") return setError(failureText(outcome));
    setDeleted(new Set(deleted).add(`${kind}:${row.id}`));
    setUndo((now) => ({ kind, rows: [...(now?.kind === kind ? now.rows : []), row] }));
  };

  const putBack = async () => {
    if (!undo) return;
    setError(null);
    const outcome = await write.send<{ restored: number }>("POST", "/api/data/restore", { kind: undo.kind, rows: undo.rows });
    if (!outcome) return;
    if (outcome.kind !== "ok") return setError(failureText(outcome));
    setNotice(t("restored", { n: outcome.data.restored }));
    setUndo(null);
    setDeleted((now) => new Set([...now].filter((key) => !undo.rows.some((row) => key === `${undo.kind}:${row.id}`))));
    lists[undo.kind].refresh();
  };

  const saved = (kind: Kind) => { setNotice(t("row_saved")); lists[kind].refresh(); };
  const foodSaved = (before: string, after: string) => {
    saved("purchases"); saved("checks"); // both lists show the food's name
    // Undo finds the food by name: under the old one it would add a second food
    if (before !== after) setUndo((now) => now && { ...now, rows: now.rows.map((row) => (row.food === before ? { ...row, food: after } : row)) });
  };
  const nothingLogged = tab !== "foods" && [lists.purchases.status, lists.checks.status].every((s) => s.state === "ok" && s.data.length === 0);

  const choose = (id: Tab) => { setTab(id); setNotice(null); setError(null); };
  // ARIA tabs: arrows, Home and End move between the tabs and only the chosen tab is in the Tab order.
  const moveBetweenTabs = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = TABS.length - 1;
    const target = { ArrowRight: index === last ? 0 : index + 1, ArrowLeft: index === 0 ? last : index - 1, Home: 0, End: last }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    choose(TABS[target].tab);
    document.getElementById(`tab-${TABS[target].tab}`)?.focus();
  };

  return (
    <>
      <PageHeader title={t("title_data")} lead={t("my_data_purpose")} />
      {nothingLogged
        ? <EmptyBlock title={t("start_title")} body={t("start_body")} action={<Link className="button button--primary" to="/bought">{t("log_purchase")}</Link>} />
        : (
          <div className="stack">
            <div className="tabs" role="tablist" aria-label={t("data_tabs")}>
              {TABS.map(({ tab: id, label }, index) => (
                <button key={id} id={`tab-${id}`} className="tabs__tab" role="tab" type="button" aria-selected={tab === id} aria-controls="data-panel"
                        tabIndex={tab === id ? 0 : -1} onClick={() => choose(id)} onKeyDown={(event) => moveBetweenTabs(event, index)}>{t(label)}</button>
              ))}
            </div>
            {notice && <p className="notice" role="status">{notice}</p>}
            {error && <p className="error" role="alert">{error}</p>}
            <div role="tabpanel" id="data-panel" aria-labelledby={`tab-${tab}`}>
              {tab === "files" ? <DataFiles onImported={() => { lists.purchases.refresh(); lists.checks.refresh(); }} />
                : tab === "foods" ? <FoodRows onSaved={foodSaved} />
                : <Async key={tab} resource={lists[tab]} skeleton={<Skeleton rows={6} />}>
                    {(rows) => <DataRows kind={tab} busy={write.pending} onSaved={() => saved(tab)}
                                         rows={rows.filter((row) => !deleted.has(`${tab}:${row.id}`))} onDelete={(row) => void remove(tab, row)} />}
                  </Async>}
            </div>
          </div>
        )}
      {undo && (
        <div className="undo" role="status">
          <span>{t(undo.kind === "purchases" ? "deleted_purchases" : "deleted_checks", { n: undo.rows.length })}</span>
          <button className="button button--tertiary" type="button" disabled={write.pending} onClick={() => void putBack()}>{t("undo")}</button>
        </div>
      )}
    </>
  );
}
