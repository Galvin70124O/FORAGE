// More > Account (BUILD_PLAN 4.3; the API is api/account.py). Reset empties the kitchen and keeps the person signed in;
// Delete removes the account and ends on the goodbye screen. Each waits for a typed confirmation, which the API checks
// again and decides on.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { failureText, useWrite } from "../api/useWrite";
import type { components } from "../api/schema";
import { PageHeader } from "../components/PageHeader";
import { t } from "../i18n";
import { Link } from "../router";
import { useSession } from "../session";
import { forgetMarks } from "./shoppingMarks";

type Counts = components["schemas"]["ResetCounts"];
type Failed = string | null;

const RESET_WORD = "reset"; // the same in every language, as in api/account.py
const plain = (value: string) => value.trim().toLowerCase();

export function Account() {
  const { person, accountDeleted } = useSession();
  const { pending, send } = useWrite();
  const [counts, setCounts] = useState<Counts | null>(null);
  const result = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (counts) result.current?.focus(); // the form it came from is gone
  }, [counts]);

  async function reset(confirm: string): Promise<Failed> {
    const outcome = await send<Counts>("POST", "/api/account/reset", { confirm });
    if (outcome === null) return null;
    if (outcome.kind !== "ok") return failureText(outcome);
    forgetMarks();
    setCounts(outcome.data);
    return null;
  }

  async function remove(confirm: string): Promise<Failed> {
    const outcome = await send("DELETE", "/api/account", { confirm });
    if (outcome === null) return null;
    if (outcome.kind !== "ok") return failureText(outcome);
    forgetMarks();
    accountDeleted();
    return null;
  }

  return (
    <>
      <PageHeader title={t("title_account")} lead={t("app_signed_in_as", { email: person.email })} />
      <div className="stack account">
        <section className="card confirm" aria-labelledby="reset-title">
          <h2 id="reset-title">{t("reset_account")}</h2>
          {counts ? (
            <>
              <p className="notice" role="status" tabIndex={-1} ref={result}>{t("reset_done", { ...counts })}</p>
              <Link className="button button--secondary" to="/">{t("go_home")}</Link>
            </>
          ) : (
            <Confirm what={t("reset_what")} label={t("type_count", { n: RESET_WORD })} expected={RESET_WORD}
                     action={t("reset_account")} pending={pending} onConfirm={reset} />
          )}
        </section>
        <section className="card confirm" aria-labelledby="delete-title">
          <h2 id="delete-title">{t("delete_account")}</h2>
          <Confirm what={t("delete_account_what")} label={t("type_email", { email: person.email })} expected={person.email}
                   action={t("delete_account")} pending={pending} onConfirm={remove} />
        </section>
      </div>
    </>
  );
}

interface ConfirmProps {
  what: string;
  label: string;
  expected: string;
  action: string;
  pending: boolean;
  onConfirm: (typed: string) => Promise<Failed>;
}

function Confirm({ what, label, expected, action, pending, onConfirm }: ConfirmProps) {
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState<Failed>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (problem) alert.current?.scrollIntoView?.({ block: "center" }); // it can land under the tab bar on a phone
  }, [problem]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    setProblem(await onConfirm(typed));
  }

  return (
    <form className="form" onSubmit={(event) => void submit(event)}>
      <p>{what}</p>
      {/* no autofill: a browser that fills the email in would confirm for the person */}
      <label className="field">{label}
        <input value={typed} maxLength={320} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
               onChange={(event) => setTyped(event.target.value)} />
      </label>
      {problem && <p className="error" role="alert" ref={alert}>{problem}</p>}
      <button className="button button--destructive" type="submit" disabled={pending || plain(typed) !== plain(expected)}>{action}</button>
    </form>
  );
}
