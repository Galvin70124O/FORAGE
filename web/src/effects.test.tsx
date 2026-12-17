// @vitest-environment jsdom
// Why: in Chrome `window.scrollTo()` returns a Promise. An effect written `useEffect(() => window.scrollTo(0, 0), [x])` hands
// that Promise to React as its cleanup, and React throws "destroy is not a function". jsdom's scrollTo returns nothing, so
// the unit tests never saw it (found by running the built app in Chrome, 17 Dec). The test stub now returns a Promise too.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { render } from "@testing-library/react";
import { useEffect } from "react";
import { describe, expect, it } from "vitest";

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const file = path.join(dir, name);
    if (statSync(file).isDirectory()) return sources(file);
    return /\.tsx?$/.test(name) && !/\.test\./.test(name) ? [file] : [];
  });
}

describe("effects never return a value by accident", () => {
  it("the test environment's scrollTo behaves like Chrome's (returns a Promise)", () => {
    expect(window.scrollTo(0, 0)).toBeInstanceOf(Promise);
  });

  it("an effect that returns scrollTo's result is caught by the stub", () => {
    function Bad() { useEffect(() => window.scrollTo(0, 0) as unknown as void, []); return null; }
    const { unmount } = render(<Bad />); // React calls the returned value as the cleanup, when the component goes away
    expect(() => unmount()).toThrow();
  });

  it("no source file writes an effect as an expression-bodied arrow", () => {
    const offenders = sources("src").filter((file) => /useEffect\(\(\) => [^{]/.test(readFileSync(file, "utf8")));
    expect(offenders).toEqual([]);
  });
});
