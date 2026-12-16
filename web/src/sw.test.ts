// The service worker (public/sw.js) caches the app shell only: never an /api response, never a write, never another
// site. Offline it serves the shell so the app can say "No connection" itself. Run in a fake worker scope.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const SOURCE = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const ORIGIN = "https://forage.example";

type Handler = (event: Record<string, unknown>) => void;

function worker(network: (request: Request) => Promise<Response>) {
  const handlers: Record<string, Handler> = {};
  const stores = new Map<string, Map<string, Response>>();
  const open = async (name: string) => {
    const store = stores.get(name) ?? new Map<string, Response>();
    stores.set(name, store);
    const key = (request: Request | string) => new URL(typeof request === "string" ? request : request.url, ORIGIN).pathname;
    return {
      addAll: vi.fn(async (paths: string[]) => { for (const path of paths) store.set(path, (await network(new Request(ORIGIN + path))).clone()); }),
      put: vi.fn(async (request: Request | string, response: Response) => { store.set(key(request), response); }),
      match: async (request: Request | string) => store.get(key(request))?.clone(),
    };
  };
  const caches = {
    open, keys: async () => [...stores.keys()], delete: vi.fn(async (name: string) => stores.delete(name)),
    match: async (request: Request | string) => {
      for (const store of stores.values()) {
        const hit = store.get(new URL(typeof request === "string" ? request : request.url, ORIGIN).pathname);
        if (hit) return hit.clone();
      }
      return undefined;
    },
  };
  const fetchSpy = vi.fn(network);
  const self = { addEventListener: (type: string, handler: Handler) => { handlers[type] = handler; }, skipWaiting: vi.fn(),
    clients: { claim: vi.fn() }, location: { origin: ORIGIN } };
  vm.runInNewContext(SOURCE, { self, caches, fetch: fetchSpy, URL, Promise, Response, Request, console });

  /** Dispatch a fetch event; returns the answer the worker gave, or null when it left the request alone. */
  async function fetchEvent(url: string, init: { method?: string; mode?: string } = {}): Promise<Response | null> {
    const request = new Request(url, { method: init.method ?? "GET" });
    Object.defineProperty(request, "mode", { value: init.mode ?? "cors" });
    let answer: Promise<Response> | null = null;
    handlers.fetch({ request, respondWith: (promise: Promise<Response>) => { answer = promise; }, waitUntil: () => {} });
    return answer ? await answer : null;
  }
  return { handlers, stores, caches, fetchSpy, self, fetchEvent };
}

const ok = (body: string, type = "text/html") => new Response(body, { status: 200, headers: { "content-type": type } });
let online: boolean;
const network = async (request: Request) => {
  if (!online) throw new TypeError("offline");
  return ok(request.url.endsWith(".js") ? "js" : "<html>shell</html>");
};

beforeEach(() => { online = true; });

describe("install and activate", () => {
  it("keeps the shell, never an API path, and takes over at once", async () => {
    const w = worker(network);
    let waited: Promise<unknown> | undefined;
    w.handlers.install({ waitUntil: (promise: Promise<unknown>) => { waited = promise; } });
    await waited;
    const cached = [...w.stores.values()][0];
    expect([...cached.keys()]).toContain("/index.html");
    expect([...cached.keys()].some((path) => path.startsWith("/api"))).toBe(false);
    expect(w.self.skipWaiting).toHaveBeenCalled();
  });

  it("deletes the caches of older versions", async () => {
    const w = worker(network);
    await w.caches.open("forage-shell-old");
    let waited: Promise<unknown> | undefined;
    w.handlers.activate({ waitUntil: (promise: Promise<unknown>) => { waited = promise; } });
    await waited;
    expect(w.caches.delete).toHaveBeenCalledWith("forage-shell-old");
  });
});

describe("what it leaves alone", () => {
  it.each(["/api/me", "/api/purchases", "/api/health", "/api"])("never touches %s", async (path) => {
    const w = worker(network);
    expect(await w.fetchEvent(ORIGIN + path)).toBeNull();
    expect(w.fetchSpy).not.toHaveBeenCalled();
  });

  it("never touches a write, even to a shell path", async () => {
    const w = worker(network);
    expect(await w.fetchEvent(ORIGIN + "/assets/app.js", { method: "POST" })).toBeNull();
    expect(await w.fetchEvent(ORIGIN + "/api/purchases", { method: "POST" })).toBeNull();
  });

  it("never touches another site", async () => {
    const w = worker(network);
    expect(await w.fetchEvent("https://accounts.google.com/o/oauth2/v2/auth")).toBeNull();
  });
});

describe("the shell", () => {
  it("serves a page from the network when online and keeps it as the shell", async () => {
    const w = worker(network);
    const page = await w.fetchEvent(ORIGIN + "/pantry", { mode: "navigate" });
    expect(await page!.text()).toBe("<html>shell</html>");
    await Promise.resolve();
    expect([...w.stores.values()].some((store) => store.has("/index.html"))).toBe(true);
  });

  it("serves the cached shell for any address when offline", async () => {
    const w = worker(network);
    await w.fetchEvent(ORIGIN + "/", { mode: "navigate" });
    online = false;
    const page = await w.fetchEvent(ORIGIN + "/shopping", { mode: "navigate" });
    expect(await page!.text()).toBe("<html>shell</html>");
  });

  it("keeps built assets: cache first, fetched once", async () => {
    const w = worker(network);
    await w.fetchEvent(ORIGIN + "/assets/index-abc.js");
    online = false;
    const again = await w.fetchEvent(ORIGIN + "/assets/index-abc.js");
    expect(await again!.text()).toBe("js");
    expect(w.fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("does not keep a failed asset answer", async () => {
    const w = worker(async () => new Response("missing", { status: 404 }));
    await w.fetchEvent(ORIGIN + "/assets/gone.js");
    expect([...w.stores.values()].every((store) => !store.has("/assets/gone.js"))).toBe(true);
  });
});
