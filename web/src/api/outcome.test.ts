// How one reply is read. The rule (BUILD_PLAN front-end rule, owner's amendment of 16 Dec): a 504 is an error with
// Retry; a 503 database_unavailable, a failed connection and any reply that is not the API's JSON mean "waking up".
import { afterEach, describe, expect, it, vi } from "vitest";
import { call, classify } from "./outcome";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const html = (status = 200) =>
  new Response("<html><body>Service waking up</body></html>", { status, headers: { "content-type": "text/html" } });

describe("classify", () => {
  it("returns the data of a JSON answer", async () => {
    expect(await classify(json({ email: "ana@example.invalid" }))).toEqual({
      kind: "ok", data: { email: "ana@example.invalid" },
    });
  });

  it("treats 204 No Content as ok with no data", async () => {
    expect(await classify(new Response(null, { status: 204 }))).toEqual({ kind: "ok", data: undefined });
  });

  it("reads 401 as signed out", async () => {
    expect(await classify(json({ detail: "not_signed_in" }, 401))).toEqual({ kind: "signed_out" });
  });

  it("sends a 504 straight to an error, never to waking", async () => {
    expect(await classify(new Response("", { status: 504 }))).toEqual({ kind: "error", status: 504, code: "timeout" });
    expect(await classify(html(504))).toEqual({ kind: "error", status: 504, code: "timeout" });
  });

  it("reads 503 database_unavailable as waking", async () => {
    expect(await classify(json({ detail: "database_unavailable" }, 503))).toEqual({ kind: "waking" });
  });

  it("reads Render's own HTML page as waking, whatever its status", async () => {
    expect(await classify(html(200))).toEqual({ kind: "waking" });
    expect(await classify(html(502))).toEqual({ kind: "waking" });
    expect(await classify(html(503))).toEqual({ kind: "waking" });
  });

  it("keeps the API's error code for a JSON error", async () => {
    expect(await classify(json({ detail: "not_found" }, 404))).toEqual({ kind: "error", status: 404, code: "not_found" });
    expect(await classify(json({ detail: "server_error" }, 500))).toEqual({ kind: "error", status: 500, code: "server_error" });
  });

  it("falls back to a generic code when a JSON error has no usable detail", async () => {
    expect(await classify(json({ detail: [{ msg: "bad" }] }, 422))).toEqual({ kind: "error", status: 422, code: "invalid" });
  });
});

describe("call", () => {
  afterEach(() => vi.unstubAllGlobals());
  const refuse = () => vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));

  it("reads a failed connection as waking when the browser thinks it is online (the API is down or asleep)", async () => {
    refuse();
    vi.stubGlobal("navigator", { onLine: true });
    expect(await call("GET", "/api/me")).toEqual({ kind: "waking" });
  });

  it("reads a failed connection as offline when the browser knows it has no connection", async () => {
    refuse();
    vi.stubGlobal("navigator", { onLine: false });
    expect(await call("GET", "/api/me")).toEqual({ kind: "offline" });
  });
});
