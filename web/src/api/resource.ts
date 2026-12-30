// "Never a blank screen while the API wakes" as a state machine. `watch` runs one request until it is settled and
// reports each state; `useResource` is the React wrapper every screen uses.
import { useCallback, useEffect, useRef, useState } from "react";
import { call, type Outcome } from "./outcome";

export const WAKING_AFTER_MS = 3000; // no answer for this long: say what is happening
export const RETRY_EVERY_MS = 3000; // while the API answers "waking"
export const GIVE_UP_AFTER_MS = 90_000; // then "Still asleep. Try again"

export type Status<T> =
  | { state: "loading" }
  | { state: "waking"; seconds: number }
  | { state: "asleep" }
  | { state: "offline" }
  | { state: "ok"; data: T }
  | { state: "error"; status: number; code: string }
  | { state: "signed_out" };

export function watch<T>(run: (signal: AbortSignal) => Promise<Outcome<T>>, on: (status: Status<T>) => void): () => void {
  const started = Date.now();
  const controller = new AbortController();
  const timers: ReturnType<typeof setTimeout>[] = [];
  let settled = false;
  let ticker: ReturnType<typeof setInterval> | undefined;

  const seconds = () => Math.floor((Date.now() - started) / 1000);
  const stop = () => {
    settled = true;
    timers.forEach(clearTimeout);
    clearInterval(ticker);
  };
  const finish = (status: Status<T>) => {
    if (settled) return;
    stop();
    on(status);
  };
  const attempt = async () => {
    const outcome = await run(controller.signal);
    if (settled) return;
    if (outcome.kind === "ok") finish({ state: "ok", data: outcome.data });
    else if (outcome.kind === "signed_out") finish({ state: "signed_out" });
    else if (outcome.kind === "offline") finish({ state: "offline" });
    else if (outcome.kind === "error") finish({ state: "error", status: outcome.status, code: outcome.code });
    else timers.push(setTimeout(attempt, RETRY_EVERY_MS)); // waking: ask again shortly
  };

  on({ state: "loading" });
  timers.push(setTimeout(() => {
    if (settled) return;
    on({ state: "waking", seconds: seconds() });
    ticker = setInterval(() => on({ state: "waking", seconds: seconds() }), 1000);
  }, WAKING_AFTER_MS));
  timers.push(setTimeout(() => {
    controller.abort();
    finish({ state: "asleep" });
  }, GIVE_UP_AFTER_MS));
  void attempt();
  return () => {
    stop();
    controller.abort();
  };
}

export interface Resource<T> {
  status: Status<T>;
  /** Start again from "loading" (the Retry button). */
  retry: () => void;
  /** Load again quietly: the data on screen stays until the new data arrives (after a save or a delete). */
  refresh: () => void;
}

export function useResource<T>(path: string | null): Resource<T> {
  const [status, setStatus] = useState<Status<T>>({ state: "loading" });
  const [round, setRound] = useState(0);
  const quiet = useRef(false);
  const shown = useRef<Status<T>>(status);
  shown.current = status;

  useEffect(() => {
    if (path === null) return;
    const keep = quiet.current && shown.current.state === "ok";
    quiet.current = false;
    return watch<T>((signal) => call<T>("GET", path, undefined, signal), (next) => {
      if (keep && (next.state === "loading" || next.state === "waking")) return; // the API is awake: keep the data
      setStatus(next);
    });
  }, [path, round]);

  const retry = useCallback(() => setRound((n) => n + 1), []);
  useEffect(() => {
    // the connection is back: ask again without waiting for a tap
    if (status.state !== "offline") return;
    if (navigator.onLine) return retry(); // it came back before this effect ran, so no event will say so
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [status.state, retry]);
  const refresh = useCallback(() => {
    quiet.current = true;
    setRound((n) => n + 1);
  }, []);
  return { status, retry, refresh };
}
