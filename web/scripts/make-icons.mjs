// Renders public/icon.svg into the PNG icons the manifest and iOS need. Run: node scripts/make-icons.mjs
// The "F" sits inside the middle 80% of the square, so the maskable icon survives any platform crop.
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const svg = readFileSync(new URL("../public/icon.svg", import.meta.url), "utf8");
const targets = { "icon-192.png": 192, "icon-512.png": 512, "icon-maskable-512.png": 512, "apple-touch-icon.png": 180 };

const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const [file, size] of Object.entries(targets)) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(`<style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
    writeFileSync(new URL(`../public/${file}`, import.meta.url), await page.screenshot({ type: "png" }));
    await page.close();
  }
} finally {
  await browser.close();
}
