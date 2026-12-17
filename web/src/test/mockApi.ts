// A stand-in for the network: each route answers with a Response (or a function that makes one), so a test can say
// "the API is asleep" (HTML), "a 504", "signed out" or real data without a server.
import { vi } from "vitest";

export type Answer = Response | (() => Response | Promise<Response>);
export type Routes = Record<string, Answer>; // key: "GET /api/me"

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
export const html = (status = 200) =>
  new Response("<html><body>Service is waking up</body></html>", { status, headers: { "content-type": "text/html" } });
export const noContent = () => new Response(null, { status: 204 });

export function mockApi(routes: Routes) {
  const seen: { method: string; path: string; body: unknown }[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = (init?.method ?? "GET").toUpperCase();
    const path = String(input);
    seen.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const answer = routes[`${method} ${path.split("?")[0]}`];
    if (!answer) return json({ detail: "not_found" }, 404);
    return typeof answer === "function" ? await answer() : answer.clone();
  });
  vi.stubGlobal("fetch", fetchMock);
  return { seen, routes };
}

export const ANA = { email: "ana@example.invalid", name: "Ana" };
