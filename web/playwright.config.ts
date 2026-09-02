import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright config for the gate harness.
 *
 * The gates measure PRODUCTION behaviour, not dev. Dev mode injects the
 * devtools overlay, HMR client and unminified React — all of which would
 * corrupt the G9 bundle measurement and add DOM the a11y scan has to ignore.
 * So `webServer` builds and serves a real production bundle.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  reporter: process.env.CI ? "line" : [["list"], ["json", { outputFile: "e2e/.results.json" }]],
  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run build && npx next start -p 3100",
    url: "http://127.0.0.1:3100/goals",
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
