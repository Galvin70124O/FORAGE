// My data's files (BUILD_PLAN 2.9): download your rows as CSV, or upload a CSV. An upload is read first and shown
// ("Recognised as purchases: 12 valid rows"), and only added when the person says so; rows already there are skipped.
import { useState } from "react";
import type { components } from "../api/schema";
import { failureText, useWrite } from "../api/useWrite";
import { t, type Key } from "../i18n";

type Report = components["schemas"]["ImportReport"];
const REFUSALS: Record<string, Key> = { unrecognised_file: "unrecognised_file", unreadable_file: "unreadable_file", too_many_rows: "too_many_rows" };

export function DataFiles({ onImported }: { onImported: () => void }) {
  const write = useWrite();
  const [csv, setCsv] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const ask = async (text: string, commit: boolean): Promise<Report | null> => {
    setError(null);
    const outcome = await write.send<Report>("POST", "/api/data/import", { csv: text, commit });
    if (!outcome) return null;
    if (outcome.kind === "ok") return outcome.data;
    setError(outcome.kind === "error" && REFUSALS[outcome.code] ? t(REFUSALS[outcome.code]) : failureText(outcome));
    return null;
  };

  const choose = async (file: File | undefined) => {
    setReport(null); setDone(null); setError(null);
    if (!file) return;
    const text = await file.text();
    setCsv(text);
    setReport(await ask(text, false));
  };

  const upload = async () => {
    const result = csv === null ? null : await ask(csv, true);
    if (!result) return;
    setReport(null);
    setDone(t("import_done", { added: result.added ?? 0, skipped: result.skipped ?? 0 }));
    onImported();
  };

  return (
    <div className="stack files">
      <section aria-labelledby="export-head">
        <h2 id="export-head">{t("export_head")}</h2>
        <p className="muted">{t("export_help")}</p>
        <div className="actions">
          <a className="button button--secondary" href="/api/data/purchases.csv" download>{t("download_purchases")}</a>
          <a className="button button--secondary" href="/api/data/checks.csv" download>{t("download_checks")}</a>
        </div>
      </section>
      <section aria-labelledby="import-head">
        <h2 id="import-head">{t("import_head")}</h2>
        <p className="muted">{t("import_help")}</p>
        <label className="field">{t("choose_file")}
          <input type="file" accept=".csv,text/csv" onChange={(event) => { void choose(event.target.files?.[0]); event.target.value = ""; }} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        {done && <p className="notice" role="status">{done}</p>}
        {report && <Preview report={report} pending={write.pending} onUpload={() => void upload()} />}
      </section>
    </div>
  );
}

function Preview({ report, pending, onUpload }: { report: Report; pending: boolean; onUpload: () => void }) {
  return (
    <div className="stack">
      <p>{t("import_found", { kind: t(report.kind === "checks" ? "pantry_checks" : "purchases").toLowerCase(), n: report.valid })}</p>
      {(report.duplicates + report.missing + report.invalid > 0) && <p className="muted">{t("import_dropped", { dup: report.duplicates, missing: report.missing, bad: report.invalid })}</p>}
      {report.valid > 0 && <button className="button button--primary" type="button" disabled={pending} onClick={onUpload}>{t("import_now", { n: report.valid })}</button>}
    </div>
  );
}
