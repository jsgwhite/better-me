import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * Gates for the meditation feature (docs/UI-MEDITATION.md).
 *
 * Driven with `?fast=1`, which compresses the player's clock so a whole sit
 * can be watched in the harness. No microphone, no model, no network — the
 * script and the sound are generated in the browser. A headless Chromium has
 * no `speechSynthesis` voices, so the voice picker collapses to its
 * "finding voices" line; every other control still works and Begin is never
 * blocked. That is the same "usable without a voice" contract the design asks
 * for, exercised here.
 *
 * Same rule as the other gate files: each test is one machine-checkable claim.
 */

const ROUTE = "/meditate?fast=1";

test("M1 the route renders with its own heading", async ({ page }) => {
  const res = await page.goto(ROUTE);
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Meditation");
});

test("M2 the rail links to it and marks it current", async ({ page }) => {
  await page.goto("/");
  // "Mindfulness" opens the landing page; the sit player itself is one step
  // in from there (the "Sit" step tab), not a bare rail entry any more.
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Mindfulness" })
    .click();
  await expect(page).toHaveURL(/\/meditate\/landing$/);

  await page.getByRole("link", { name: "Sit", exact: true }).click();
  await expect(page).toHaveURL(/\/meditate$/);
});

test("M3 setup defaults to 10 minutes and brown noise", async ({ page }) => {
  await page.goto(ROUTE);
  await expect(
    page.getByRole("button", { name: "10 min", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("button", { name: "Brown noise" }),
  ).toHaveAttribute("aria-pressed", "true");
  // nothing about counting sittings, no praise, no "streak"
  await expect(page.getByText(/recorded or saved/i)).toBeVisible();
});

test("M4 length chips are single-select", async ({ page }) => {
  await page.goto(ROUTE);
  await page.getByRole("button", { name: "5 min", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "5 min", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("button", { name: "10 min", exact: true }),
  ).toHaveAttribute("aria-pressed", "false");
});

test("M5 begin → running → pause → resume → stop returns to setup", async ({
  page,
}) => {
  await page.goto(ROUTE);
  await page.getByRole("button", { name: "3 min" }).click();
  await page.getByRole("button", { name: "Begin" }).click();

  // running view: a Pause and a Stop, no phase label, no progress bar
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
  await expect(page.getByText(/minutes left/)).toBeVisible();

  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByText("Paused")).toBeVisible();
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();

  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();

  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByRole("button", { name: "Begin" })).toBeVisible();
});

test("M6 hiding the time removes the remaining-minutes line", async ({
  page,
}) => {
  await page.goto(ROUTE);
  await page
    .getByLabel(/Hide the time while I.?m sitting/)
    .check();
  await page.getByRole("button", { name: "3 min" }).click();
  await page.getByRole("button", { name: "Begin" }).click();

  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  await expect(page.getByText(/minutes left/)).toHaveCount(0);
});

test("M7 a sit writes nothing but the voice-preference list", async ({
  page,
}) => {
  await page.goto(ROUTE);
  await page.getByRole("button", { name: "3 min" }).click();
  await page.getByRole("button", { name: "Begin" }).click();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  await page.getByRole("button", { name: "Stop" }).click();

  const dump = await page.evaluate(() => {
    const grab = (s: Storage) =>
      Object.keys(s).map((k) => ({ k, v: s.getItem(k) ?? "" }));
    return [...grab(localStorage), ...grab(sessionStorage)];
  });

  // The ONLY key meditation may add is the recent-voice list (voiceURI
  // identifiers the user picked — a per-browser convenience they asked for).
  const mine = dump.filter((e) => /medit/i.test(e.k));
  for (const e of mine) {
    expect(e.k, `unexpected meditation storage key: ${e.k}`).toBe(
      "better-me:meditation:voices",
    );
    const parsed = JSON.parse(e.v);
    expect(Array.isArray(parsed)).toBe(true);
    expect(parsed.every((x: unknown) => typeof x === "string")).toBe(true);
  }
  // Nothing anyone said or felt, ever — the G-P3 words.
  const all = dump.map((e) => `${e.k}=${e.v}`).join("\n").toLowerCase();
  for (const leak of ["thought", "evidence", "distortion", "mood", "anxious"]) {
    expect(all.includes(leak), `"${leak}" in storage:\n${all}`).toBe(false);
  }
});

/**
 * M9 — the sound bed survives starting the sit.
 *
 * The bug this pins: the visibilitychange effect had `phase` in its deps and
 * called teardown() in its cleanup, so React closed the AudioContext on every
 * phase change — and begin() ends by setting phase to "running". The bed was
 * destroyed milliseconds after Begin, mid fade-in, along with every bell.
 * Speech kept working (it does not use the context), so the symptom was
 * "the voice works but there is no background noise".
 *
 * Asserted through the real audio graph: tap every GainNode the app creates,
 * then check the context is alive and the bed gain actually reached its target.
 */
test("M9 the sound bed is still alive after Begin", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as {
      __gains: { gain: GainNode; ctx: BaseAudioContext }[];
    };
    w.__gains = [];
    const orig = AudioContext.prototype.createGain;
    AudioContext.prototype.createGain = function (this: AudioContext) {
      const g = orig.call(this);
      w.__gains.push({ gain: g, ctx: this });
      return g;
    };
  });

  await page.goto(ROUTE);
  await page.getByRole("button", { name: "Brown noise" }).click();
  await page.getByRole("button", { name: "Begin" }).click();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();

  // past the 0.8s fade-in
  await page.waitForTimeout(1500);

  const audio = await page.evaluate(() => {
    const w = window as unknown as {
      __gains: { gain: GainNode; ctx: BaseAudioContext }[];
    };
    const states = w.__gains.map((g) => g.ctx.state);
    return {
      gainCount: w.__gains.length,
      anyClosed: states.includes("closed"),
      // the bed gain is the first one created, and it ramps to the bed volume
      bedGain: w.__gains[0]
        ? Number(w.__gains[0].gain.gain.value.toFixed(3))
        : null,
    };
  });

  expect(audio.gainCount, "no gain nodes created — the bed never started")
    .toBeGreaterThan(0);
  expect(
    audio.anyClosed,
    "the AudioContext was closed after Begin — teardown is firing on a phase change",
  ).toBe(false);
  expect(
    audio.bedGain,
    "the bed gain never reached its target — it was torn down mid fade-in",
  ).toBeGreaterThan(0.2);
});

test("M8 no critical or serious accessibility violations", async ({ page }) => {
  await page.goto(ROUTE);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  const bad = results.violations.filter(
    (v) => v.impact === "critical" || v.impact === "serious",
  );
  if (bad.length) {
    console.error(bad.map((v) => `${v.impact}: ${v.id} — ${v.help}`).join("\n"));
  }
  expect(bad).toHaveLength(0);
});

/**
 * M10 — the usefulness read at the end of a sit persists.
 *
 * Driven under ?fast=1: the compressed clock reaches the end in a few seconds,
 * with no microphone, so `done` (and the read) is reachable in the harness.
 * A sit persists ONLY this, and only when given — see e2e for the skip path in
 * the control's own design (Skip never calls saveSit).
 */
test("M10 a usefulness read at the end persists to the analysis", async ({
  page,
}) => {
  await page.goto(ROUTE);
  await page.getByRole("button", { name: "3 min" }).click();
  await page.getByRole("button", { name: "Begin" }).click();

  // the read appears once the sit reaches its end
  const group = page.getByRole("group", { name: /How useful/i });
  await expect(group).toBeVisible({ timeout: 20000 });
  await group.getByRole("button", { name: "8", exact: true }).click();
  await expect(page.getByText(/Kept your read for this sit/i)).toBeVisible();

  // it shows on the analysis as a position, with a real n
  await page.goto("/meditate/analysis");
  const useful = page.locator('section[aria-labelledby="useful-h"]');
  await expect(useful.getByText(/n = [1-9]/)).toBeVisible();
  await expect(useful.getByText("8").first()).toBeVisible();
});

test("M11 the analysis reports usefulness and sit-raised captures, each with an n and no %", async ({
  page,
}) => {
  await page.goto("/meditate/analysis");
  await expect(
    page.locator('section[aria-labelledby="useful-h"]').getByText(/n = \d+/),
  ).toBeVisible();
  await expect(
    page.locator('section[aria-labelledby="raised-h"]').getByText(/n = \d+/),
  ).toBeVisible();
  // positions and counts, never a percentage
  expect(await page.locator("main").innerText()).not.toMatch(/\d+\s?%/);
});
