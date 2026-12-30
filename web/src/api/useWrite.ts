// One state-changing request at a time: a second tap while the first is still travelling does nothing, so a fast
// double tap saves once. The signed-out answer sends the person back to sign in, as every read does.
import { useCallback, useRef, useState } from "react";
import { t } from "../i18n";
import { useSession } from "../session";
import { call, type Outcome } from "./outcome";

/** The sentence for a request that did not go through: a refusal we have words for, else a general one. */
export function failureText(outcome: Exclude<Outcome<unknown>, { kind: "ok" }>): string {
  if (outcome.kind === "offline") return t("no_connection");
  if (outcome.kind === "error" && (outcome.code === "future_date" || outcome.code === "too_old")) return t(outcome.code);
  return t("error_generic");
}

export function useWrite() {
  const { expire } = useSession();
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const send = useCallback(async <T,>(method: string, path: string, body?: unknown): Promise<Outcome<T> | null> => {
    if (busy.current) return null;
    busy.current = true;
    setPending(true);
    const outcome = await call<T>(method, path, body);
    busy.current = false;
    setPending(false);
    if (outcome.kind === "signed_out") expire();
    return outcome;
  }, [expire]);
  return { pending, send };
}
