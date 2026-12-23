// A fake API for the browser tests: answers by "METHOD /path"; anything else is a 404 JSON like the real one.
import type { Page, Route } from "@playwright/test";

export type Handler = (route: Route) => Promise<void> | void;
export const jsonReply = (body: unknown, status = 200): Handler => (route) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
export const htmlReply = (status = 200): Handler => (route) =>
  route.fulfill({ status, contentType: "text/html", body: "<html><body>Service waking up</body></html>" });
/** Several answers at once: `{ "GET /api/home": HOME }` as handlers. */
export const replies = (answers: Record<string, unknown>): Record<string, Handler> =>
  Object.fromEntries(Object.entries(answers).map(([key, body]) => [key, jsonReply(body)]));
export const down: Handler = (route) => route.abort("connectionrefused");

export const ANA = { email: "ana@example.invalid", name: "Ana" };

/** Install handlers; the returned object lets a test swap one while the page is open (the API "waking up"). */
export async function fakeApi(page: Page, handlers: Record<string, Handler>) {
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    const handler = handlers[`${route.request().method()} ${url.pathname}`] ?? jsonReply({ detail: "not_found" }, 404);
    return handler(route);
  });
  return handlers;
}

/** Start recording layout shifts (CLS) before the page's own scripts run. */
export async function recordShifts(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { __cls: number }).__cls = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) {
        if (!entry.hadRecentInput) (window as unknown as { __cls: number }).__cls += entry.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
}
export const shifts = (page: Page) => page.evaluate(() => (window as unknown as { __cls: number }).__cls);
