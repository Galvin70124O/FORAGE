// One request, read into one of four outcomes. Rules (BUILD_PLAN front-end rule, amended 16 Dec):
// 401 is signed out; a 504 is an error with Retry; a 503 database_unavailable, a failed connection and any reply
// that is not the API's JSON (Render's own loading page) all mean "waking up". The API never answers an error
// with HTML, so HTML is never a "broken app".
export type Outcome<T> =
  | { kind: "ok"; data: T }
  | { kind: "waking" }
  | { kind: "offline" } // the browser itself has no connection: not the API's fault, and waiting will not help
  | { kind: "signed_out" }
  | { kind: "error"; status: number; code: string };

const TIMEOUT_STATUS = 504; // Vercel's 120 s limit

export async function classify<T>(response: Response): Promise<Outcome<T>> {
  if (response.status === 401) return { kind: "signed_out" };
  if (response.status === TIMEOUT_STATUS) return { kind: "error", status: TIMEOUT_STATUS, code: "timeout" };
  if (response.status === 204) return { kind: "ok", data: undefined as T };
  if (!(response.headers.get("content-type") ?? "").includes("application/json")) return { kind: "waking" };
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { kind: "waking" };
  }
  if (response.ok) return { kind: "ok", data: body as T };
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (response.status === 503 && detail === "database_unavailable") return { kind: "waking" };
  return { kind: "error", status: response.status, code: typeof detail === "string" ? detail : "invalid" };
}

/** No clear answer: the server may have done what was asked, and only the reply was lost. */
export const unclear = (outcome: Outcome<unknown>): boolean =>
  outcome.kind === "waking" || outcome.kind === "offline" || (outcome.kind === "error" && outcome.code === "timeout");

/** Send one request. Never throws: a failed connection is "offline" when the browser knows it has none, else "waking"
 *  (the API is asleep or down). */
export async function call<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<Outcome<T>> {
  const headers: Record<string, string> = {};
  if (method !== "GET") headers["X-Forage"] = "1"; // the API's CSRF rule for every state change
  if (body !== undefined) headers["Content-Type"] = "application/json";
  try {
    const response = await fetch(path, {
      method, headers, signal, cache: "no-store", body: body === undefined ? undefined : JSON.stringify(body),
    });
    return await classify<T>(response);
  } catch {
    return typeof navigator !== "undefined" && navigator.onLine === false ? { kind: "offline" } : { kind: "waking" };
  }
}
