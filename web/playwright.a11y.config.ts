import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// BUILD_PLAN 5.3: the axe sweep, on its own because it renders every screen and state in both themes and sizes.
export default defineConfig({ ...base, testIgnore: undefined, testMatch: "a11y.spec.ts", fullyParallel: true, workers: 4 });
