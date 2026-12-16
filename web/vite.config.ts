import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Dev: /api goes to a local API (uvicorn api.main:create_app --factory --port 8000), so the cookie stays first-party.
export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/api": "http://localhost:8000" } },
  test: { include: ["src/**/*.test.{ts,tsx}"], setupFiles: ["./src/test/setup.ts"] },
});
