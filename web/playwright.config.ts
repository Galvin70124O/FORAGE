import { defineConfig } from "@playwright/test";

// The built app served by `vite preview`, driven by the installed Chrome (no browser download). The API is mocked at
// the network layer: it always needs a Google session, so there is no local single-user mode to run against.
// Each checkout tests its own build: agents set E2E_PORT, or one would silently test another's.
const PORT = Number(process.env.E2E_PORT ?? 4173);

export default defineConfig({
  testDir: "e2e",
  testIgnore: "a11y.spec.ts", // axe over every screen and state is slow: `npm run a11y`
  timeout: 60_000,
  webServer: { command: `npm.cmd run preview -- --port ${PORT} --strictPort`, url: `http://localhost:${PORT}`, reuseExistingServer: true },
  use: { baseURL: `http://localhost:${PORT}`, channel: "chrome", viewport: { width: 390, height: 844 } },
});
