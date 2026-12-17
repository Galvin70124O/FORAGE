import { defineConfig } from "@playwright/test";

// The built app served by `vite preview`, driven by the installed Chrome (no browser download). The API is mocked at
// the network layer: it always needs a Google session, so there is no local single-user mode to run against.
export default defineConfig({
  testDir: "e2e",
  testIgnore: "a11y.spec.ts", // axe over every screen and state is slow: `npm run a11y`
  timeout: 60_000,
  webServer: { command: "npm.cmd run preview -- --port 4173 --strictPort", url: "http://localhost:4173", reuseExistingServer: true },
  use: { baseURL: "http://localhost:4173", channel: "chrome", viewport: { width: 390, height: 844 } },
});
