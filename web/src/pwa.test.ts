// BUILD_PLAN 2.3: installable (manifest, icons, links) and a service worker that caches the shell only.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url));
const manifest = JSON.parse(read("public/manifest.webmanifest").toString("utf8")) as {
  name: string; short_name: string; start_url: string; scope: string; display: string; background_color: string;
  theme_color: string; icons: { src: string; sizes: string; type: string; purpose?: string }[];
};

/** Width and height from a PNG's IHDR chunk. */
function pngSize(path: string): [number, number] {
  const png = read(path);
  expect(png.subarray(1, 4).toString("ascii")).toBe("PNG");
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

describe("manifest", () => {
  it("is what Chrome and Safari need to install the app", () => {
    expect(manifest.name).toBe("FORAGE");
    expect(manifest.short_name).toBe("FORAGE");
    expect(manifest.start_url).toBe("/");
    expect(manifest.scope).toBe("/");
    expect(manifest.display).toBe("standalone");
  });

  it("uses the kitchen shelf's white for the splash and the status bar (DESIGN.md --bg, light default)", () => {
    expect(manifest.background_color).toBe("#ffffff");
    expect(manifest.theme_color).toBe("#ffffff");
  });

  it("lists a 192, a 512 and a maskable 512 icon, each file the size it claims", () => {
    const sizes = manifest.icons.map((icon) => icon.sizes);
    expect(sizes).toEqual(expect.arrayContaining(["192x192", "512x512"]));
    expect(manifest.icons.some((icon) => icon.purpose === "maskable" && icon.sizes === "512x512")).toBe(true);
    for (const icon of manifest.icons) {
      const [w, h] = icon.sizes.split("x").map(Number);
      expect(pngSize(`public${icon.src}`)).toEqual([w, h]);
      expect(icon.type).toBe("image/png");
    }
  });
});

describe("index.html", () => {
  const html = read("index.html").toString("utf8");
  it("links the manifest, an icon and an Apple touch icon (180 px, for Add to Home Screen)", () => {
    expect(html).toContain('rel="manifest" href="/manifest.webmanifest"');
    expect(html).toContain('rel="icon"');
    expect(html).toContain('rel="apple-touch-icon" href="/apple-touch-icon.png"');
    expect(pngSize("public/apple-touch-icon.png")).toEqual([180, 180]);
  });
  it("lets the installed iPhone app run full screen", () => {
    expect(html).toContain('name="apple-mobile-web-app-capable" content="yes"');
  });
});

describe("vercel.json headers", () => {
  const config = JSON.parse(read("vercel.json").toString("utf8")) as { headers?: { source: string; headers: { key: string; value: string }[] }[] };
  it("never lets the CDN keep the service worker, so a new version reaches people", () => {
    const rule = config.headers?.find((entry) => entry.source === "/sw.js");
    expect(rule?.headers).toContainEqual({ key: "Cache-Control", value: "no-cache" });
  });
});
