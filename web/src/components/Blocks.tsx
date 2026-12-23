// The states DESIGN.md §7 asks of every block: loading (flat bars, no shimmer), waking up, still asleep, error, empty.
import type { ReactNode } from "react";
import { t } from "../i18n";
import { GIVE_UP_AFTER_MS } from "../api/resource";

export function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="skeleton" role="status" aria-label={t("loading")}>
      {Array.from({ length: rows }, (_, i) => <span className="skeleton__bar" key={i} />)}
    </div>
  );
}

/** The shelf before its foods are in: blank shapes on the planks they will stand on. */
export function ShelfSkeleton() {
  return (
    <div className="shelf shelf--loading" role="status" aria-label={t("loading")}>
      {Array.from({ length: 6 }, (_, i) => (
        <span className="item" key={i}>
          <span className="item__type" />
          <span className="item__pic"><span className="blank" /></span>
          <span className="plank" />
          <span className="item__text"><span className="blank blank--word" /></span>
        </span>
      ))}
    </div>
  );
}

export function WakingUp({ seconds }: { seconds: number }) {
  const max = GIVE_UP_AFTER_MS / 1000;
  return (
    <div className="state" role="status" aria-live="polite">
      <h2 className="state__title">{t("waking_title")}</h2>
      <p className="state__body">{t("waking_body")}</p>
      <progress className="state__progress" max={max} value={Math.min(seconds, max)} aria-hidden="true" />
      <p className="state__meta">{t("waking_progress", { seconds: Math.min(seconds, max), max })}</p>
    </div>
  );
}

export function Offline({ retry }: { retry: () => void }) {
  return (
    <div className="state" role="alert">
      <h2 className="state__title">{t("no_connection")}</h2>
      <p className="state__body">{t("no_connection_body")}</p>
      <button className="button button--secondary" type="button" onClick={retry}>{t("retry")}</button>
    </div>
  );
}

export function Asleep({ retry }: { retry: () => void }) {
  return (
    <div className="state" role="alert">
      <h2 className="state__title">{t("asleep_title")}</h2>
      <p className="state__body">{t("asleep_body")}</p>
      <button className="button button--primary" type="button" onClick={retry}>{t("try_again")}</button>
    </div>
  );
}

const ERROR_TEXT: Record<string, "error_timeout" | "error_server"> = { timeout: "error_timeout", server_error: "error_server" };

export function ErrorBlock({ code, retry, lastGood }: { code: string; retry: () => void; lastGood?: Date | null }) {
  const sentence = t(ERROR_TEXT[code] ?? "error_generic");
  return (
    <div className="state" role="alert">
      <h2 className="state__title">{t("error_title")}</h2>
      <p className="state__body">
        {sentence}
        {lastGood ? ` ${t("last_good", { time: lastGood.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) })}` : ""}
      </p>
      <button className="button button--secondary" type="button" onClick={retry}>{t("retry")}</button>
    </div>
  );
}

/** A card that keeps its frame and head when empty: one sentence on what will appear and one action. */
export function EmptyBlock({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="state state--empty">
      <h2 className="state__title">{title}</h2>
      <p className="state__body">{body}</p>
      {action}
    </div>
  );
}
