// The "Waking up" state machine (BUILD_PLAN front-end rule): after 3 s without an answer the place for content shows
// "waking"; a waking answer retries every 3 s; after 90 s it gives up as "asleep"; an error stops and waits for Retry.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Outcome } from "./outcome";
import { GIVE_UP_AFTER_MS, RETRY_EVERY_MS, WAKING_AFTER_MS, watch, type Status } from "./resource";

const ok = (data: unknown): Outcome<unknown> => ({ kind: "ok", data });
const waking: Outcome<unknown> = { kind: "waking" };

function run(attempts: (() => Promise<Outcome<unknown>>)[]) {
  const seen: Status<unknown>[] = [];
  let calls = 0;
  const cancel = watch(() => (attempts[Math.min(calls++, attempts.length - 1)]()), (s) => seen.push(s));
  return { seen, cancel, calls: () => calls, last: () => seen[seen.length - 1] };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("watch", () => {
  it("shows loading first and the data as soon as it comes, never 'waking' for a fast answer", async () => {
    const r = run([async () => ok({ a: 1 })]);
    await vi.advanceTimersByTimeAsync(0);
    expect(r.seen.map((s) => s.state)).toEqual(["loading", "ok"]);
    await vi.advanceTimersByTimeAsync(WAKING_AFTER_MS + 1000);
    expect(r.last().state).toBe("ok");
  });

  it("switches to waking after 3 s with no answer, then to the data when it arrives", async () => {
    let answer!: (o: Outcome<unknown>) => void;
    const r = run([() => new Promise((resolve) => { answer = resolve; })]);
    await vi.advanceTimersByTimeAsync(WAKING_AFTER_MS - 1);
    expect(r.last().state).toBe("loading");
    await vi.advanceTimersByTimeAsync(1);
    expect(r.last().state).toBe("waking");
    answer(ok("kitchen"));
    await vi.advanceTimersByTimeAsync(0);
    expect(r.last()).toEqual({ state: "ok", data: "kitchen" });
  });

  it("retries a waking answer every 3 s and recovers when the API comes back", async () => {
    const r = run([async () => waking, async () => waking, async () => ok("back")]);
    await vi.advanceTimersByTimeAsync(0);
    expect(r.calls()).toBe(1);
    await vi.advanceTimersByTimeAsync(RETRY_EVERY_MS);
    expect(r.calls()).toBe(2);
    expect(r.last().state).toBe("waking");
    await vi.advanceTimersByTimeAsync(RETRY_EVERY_MS);
    expect(r.last()).toEqual({ state: "ok", data: "back" });
  });

  it("counts the seconds while waking, for the plain progress line", async () => {
    const r = run([async () => waking]);
    await vi.advanceTimersByTimeAsync(WAKING_AFTER_MS + 4000);
    expect(r.last()).toEqual({ state: "waking", seconds: 7 });
  });

  it("gives up as asleep after 90 s and stops retrying", async () => {
    const r = run([async () => waking]);
    await vi.advanceTimersByTimeAsync(GIVE_UP_AFTER_MS + 1);
    expect(r.last().state).toBe("asleep");
    const calls = r.calls();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(r.calls()).toBe(calls);
  });

  it("stops at an error without retrying (a 504 is not waking)", async () => {
    const r = run([async () => ({ kind: "error", status: 504, code: "timeout" })]);
    await vi.advanceTimersByTimeAsync(RETRY_EVERY_MS * 3);
    expect(r.last()).toEqual({ state: "error", status: 504, code: "timeout" });
    expect(r.calls()).toBe(1);
  });

  it("reports offline at once, without waiting 3 s and without retrying", async () => {
    const r = run([async () => ({ kind: "offline" })]);
    await vi.advanceTimersByTimeAsync(0);
    expect(r.last().state).toBe("offline");
    await vi.advanceTimersByTimeAsync(RETRY_EVERY_MS * 5);
    expect(r.calls()).toBe(1);
  });

  it("reports signed out", async () => {
    const r = run([async () => ({ kind: "signed_out" })]);
    await vi.advanceTimersByTimeAsync(0);
    expect(r.last().state).toBe("signed_out");
  });

  it("stops everything when cancelled", async () => {
    const r = run([async () => waking]);
    await vi.advanceTimersByTimeAsync(0);
    r.cancel();
    const calls = r.calls();
    const shown = r.seen.length;
    await vi.advanceTimersByTimeAsync(GIVE_UP_AFTER_MS);
    expect(r.calls()).toBe(calls);
    expect(r.seen.length).toBe(shown);
  });
});
