// web/vercel.json decides what the browser gets. Guard: /api keeps going to the API, /check keeps the old test page,
// and every other path falls back to the app so a deep link such as /pantry loads it (BUILD_PLAN 2.1).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

interface Rewrite { source: string; destination: string }
const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8")) as {
  rewrites: Rewrite[]; buildCommand?: string; outputDirectory?: string;
};

/** The destination of the first rewrite whose source matches `path` (Vercel applies rewrites in order). */
function resolve(path: string): string | undefined {
  for (const { source, destination } of config.rewrites) {
    const pattern = new RegExp("^" + source.replace(/:path\*/g, "(.*)") + "$");
    const match = pattern.exec(path);
    if (match) return destination.replace(":path*", match[1] ?? "");
  }
  return undefined;
}

describe("vercel.json", () => {
  it("sends /api to the Render API, whatever comes after", () => {
    expect(resolve("/api/me")).toBe("https://forage-api.onrender.com/api/me");
    expect(resolve("/api/auth/callback")).toBe("https://forage-api.onrender.com/api/auth/callback");
  });

  it("never lets the app fallback answer an /api path", () => {
    expect(config.rewrites[0].source).toBe("/api/:path*");
  });

  it("keeps the old test page at /check", () => {
    expect(resolve("/check")).toBe("/check.html");
  });

  it("falls back to the app for deep links", () => {
    expect(resolve("/pantry")).toBe("/index.html");
    expect(resolve("/more/account")).toBe("/index.html");
  });

  it("builds the Vite app from web/", () => {
    expect(config.buildCommand).toBe("npm run build");
    expect(config.outputDirectory).toBe("dist");
  });
});
