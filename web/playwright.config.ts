import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright config for the gate harness.
 *
 * The gates measure PRODUCTION behaviour, not dev, so the webServers build and
 * serve a real production bundle.
 *
 * TWO worlds, on two ports, with two throwaway databases that never touch each
 * other:
 *
 *   3100  the DEMO world — seeded from the fixtures (BETTER_ME_SEED=demo), with
 *         the clock fixed at 21:00 (BETTER_ME_CLOCK) for the routine for now. Every
 *         existing gate runs here and asserts the fixture numbers. `today()`
 *         returns the fixture date in this mode, so date-keyed assertions stay
 *         deterministic.
 *   3101  the EMPTY world — a blank database (BETTER_ME_SEED=empty), for
 *         e2e/empty-state.spec.ts. It renders "nothing tracked yet" and n = 0
 *         without any chance of perturbing the seeded assertions next door.
 */
/**
 * The gates assert the deterministic (no-model) behaviour, so they must never
 * pick up a real key from the developer's .env.local — Next does not override
 * variables that are already defined, even as empty strings. Without this the
 * suite passes in CI and fails on any machine that has a key configured.
 */
const NO_MODEL_KEYS = { ANTHROPIC_API_KEY: "", GOOGLE_API_KEY: "" };

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  reporter: process.env.CI ? "line" : [["list"], ["json", { outputFile: "e2e/.results.json" }]],
  use: { trace: "retain-on-failure" },
  projects: [
    {
      name: "demo",
      testIgnore: /empty-state\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], baseURL: "http://127.0.0.1:3100" },
    },
    {
      name: "empty",
      testMatch: /empty-state\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], baseURL: "http://127.0.0.1:3101" },
    },
  ],
  webServer: [
    {
      env: { ...NO_MODEL_KEYS, BETTER_ME_DB_PATH: ".data/e2e.db", BETTER_ME_SEED: "demo", BETTER_ME_SAMPLE_INPUT: "on", BETTER_ME_CLOCK: "21:00" },
      command:
        "rm -rf .next && rm -f .data/e2e.db .data/e2e.db-shm .data/e2e.db-wal && npm run build && npx next start -p 3100",
      url: "http://127.0.0.1:3100/goals",
      reuseExistingServer: false,
      timeout: 180_000,
    },
    {
      env: { ...NO_MODEL_KEYS, BETTER_ME_DB_PATH: ".data/e2e-empty.db", BETTER_ME_SEED: "empty" },
      // Reuses the build from the first server's command; just needs a clean db.
      command:
        "rm -f .data/e2e-empty.db .data/e2e-empty.db-shm .data/e2e-empty.db-wal && until [ -f .next/BUILD_ID ]; do sleep 1; done && npx next start -p 3101",
      url: "http://127.0.0.1:3101/goals",
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
});
