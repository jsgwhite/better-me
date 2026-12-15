import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * Gates for the artefacts library and its calendar (docs/UI-ARTEFACTS.md §8).
 *
 * The claims worth machine-checking here are the ones a refactor could quietly
 * undo: the calendar opens where the data actually is, every reveal is
 * reachable by keyboard as well as by mouse, anything that starts audio offers
 * to stop it, and the calendar has not become a heatmap.
 */

const CAL = "/analysis?view=calendar";
const LIST = "/analysis?view=list";

test("AR1 the route renders and opens on the busiest month", async ({ page }) => {
  const res = await page.goto("/analysis");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Analysis");
  await expect(
    page.getByRole("navigation", { name: "Analysis" }).getByRole("link", { name: "Calendar" }),
  ).toHaveAttribute("aria-current", "page");
  // August holds 4 sessions, 4 artefacts and 29 logged days; September holds
  // only the stray transcript, and "today" (1 Sep) is empty.
  await expect(
    page.getByRole("heading", { level: 2, name: "August 2026" }),
  ).toBeVisible();
});

test("AR2 the old Calendar addresses redirect into the Analysis place (#95)", async ({ page }) => {
  await page.goto("/timeline");
  await expect(page).toHaveURL(/\/analysis\?view=calendar$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Analysis");
  // the query is kept, so a shared month or list link still lands where it pointed
  await page.goto("/artefacts?view=calendar&month=2026-08");
  await expect(page).toHaveURL(/\/analysis\?view=calendar&month=2026-08$/);
  await page.goto("/artefacts?view=list");
  await expect(page).toHaveURL(/\/analysis\?view=list$/);
  await page.goto("/goals/analysis?area=emotional");
  await expect(page).toHaveURL(/\/analysis\/areas\?area=emotional$/);
  await page.goto("/goals/analysis/patterns");
  await expect(page).toHaveURL(/\/analysis\/patterns$/);
});

test("AR2b the rail says Analysis, not Calendar, and its tabs reach every analysis page (#95)", async ({ page }) => {
  await page.goto("/");
  const rail = page.getByRole("navigation").filter({ has: page.getByRole("link", { name: "Home" }) }).first();
  await expect(rail.getByRole("link", { name: "Calendar" })).toHaveCount(0);
  await rail.getByRole("link", { name: "Analysis" }).click();
  await expect(page).toHaveURL(/\/analysis$/);
  const tabs = page.getByRole("navigation", { name: "Analysis" });
  for (const [name, url, h1] of [
    ["Your areas", /\/analysis\/areas$/, "Your areas"],
    ["Patterns", /\/analysis\/patterns$/, "What moves with your read of the day"],
    ["Findings", /\/analysis\?view=analysis$/, "Analysis"],
    ["List", /\/analysis\?view=list$/, "Analysis"],
  ] as const) {
    await page.getByRole("navigation", { name: "Analysis" }).getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL(url);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(h1);
    await expect(tabs.getByRole("link", { name, exact: true })).toHaveAttribute("aria-current", "page");
  }
});

test("AR3 a session mark reveals its detail and a link into the session", async ({
  page,
}) => {
  await page.goto(CAL);
  // the whole day is the target, not a mark inside it
  const cell = page.getByRole("gridcell", { name: /11 Aug — session 4/i });
  await expect(cell).toBeVisible();
  await cell.click();

  const panel = page.getByRole("region", { name: /What happened on 11 Aug/ });
  await expect(panel).toBeVisible();
  await expect(panel.getByText(/mood 6 → 7/)).toBeVisible();
  await expect(
    panel.getByRole("link", { name: "↗ Open session" }),
  ).toHaveAttribute("href", "/sessions/sleep-session-4");
});

test("AR4 a logged day names what was logged, with its own denominator", async ({
  page,
}) => {
  // The per-metric sparklines were removed from the day panel (the owner asked
  // for the graph area to go). The claim that replaces the old one: the day
  // still states plainly what was logged, counted against how many are tracked
  // — a fact with its denominator, not a chart and not a bare number.
  await page.goto(CAL);
  // 5 Aug is a log-only day in the fixtures
  await page.getByRole("gridcell", { name: /^5 Aug/ }).click();
  const card = page.getByRole("region", { name: /What happened on 5 Aug/ });
  await expect(card).toBeVisible();
  await expect(card.getByText(/Logged \d+ of \d+ metrics/)).toBeVisible();
  // the metrics are named, not just counted
  expect(await card.locator("li").count()).toBeGreaterThan(0);
});

/**
 * A speechSynthesis that actually speaks, so the button's state machine is
 * tested rather than the runner's text-to-speech setup.
 *
 * This has to be stubbed: a headless Linux CI box has no voices at all, so
 * `speak()` fails immediately and the button correctly never enters its
 * speaking state — which is right behaviour and a useless test. macOS locally
 * has voices and passes. Neither environment tests the swap on purpose.
 */
async function stubSpeech(page: import("@playwright/test").Page) {
  await page.addInitScript(() => {
    let current: { onstart?: () => void; onend?: () => void } | null = null;
    const synth = {
      speaking: false,
      getVoices: () => [],
      addEventListener: () => {},
      removeEventListener: () => {},
      resume: () => {},
      pause: () => {},
      cancel() {
        if (current) {
          const u = current;
          current = null;
          synth.speaking = false;
          u.onend?.();
        }
      },
      speak(u: { onstart?: () => void; onend?: () => void }) {
        current = u;
        synth.speaking = true;
        // async, like the real thing
        setTimeout(() => u.onstart?.(), 0);
      },
    };
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      get: () => synth,
    });
  });
}

test("AR5 the transcript's read-aloud control swaps to Stop and back", async ({
  page,
}) => {
  await stubSpeech(page);
  await page.goto("/analysis?view=calendar&month=2026-09");
  await page.getByRole("gridcell", { name: /3 Sept? — a transcript/i }).click();

  const play = page.getByRole("button", { name: "Read aloud" });
  await expect(play).toBeVisible();
  await expect(play).toHaveAttribute("aria-pressed", "false");

  await play.click();
  const stop = page.getByRole("button", { name: "Stop reading aloud" });
  await expect(stop).toBeVisible();
  await expect(stop).toHaveAttribute("aria-pressed", "true");

  await stop.click();
  await expect(page.getByRole("button", { name: "Read aloud" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Read aloud" }),
  ).toHaveAttribute("aria-pressed", "false");
});

test("AR5b when speech cannot start, the control stays offering to start", async ({
  page,
}) => {
  // The honest path, and the one CI actually runs: no voices, speak() does
  // nothing. The button must NOT sit there saying "Stop" over silence.
  await page.addInitScript(() => {
    const synth = {
      speaking: false,
      getVoices: () => [],
      addEventListener: () => {},
      removeEventListener: () => {},
      resume: () => {},
      cancel: () => {},
      speak: (u: { onerror?: () => void }) => setTimeout(() => u.onerror?.(), 0),
    };
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      get: () => synth,
    });
  });
  await page.goto("/analysis?view=calendar&month=2026-09");
  await page.getByRole("gridcell", { name: /3 Sept? — a transcript/i }).click();
  await page.getByRole("button", { name: "Read aloud" }).click();
  await expect(page.getByRole("button", { name: "Read aloud" })).toBeVisible({
    timeout: 3000,
  });
});

test("AR10 a day's panel shows the self-recorded reading, as values not a score", async ({
  page,
}) => {
  await page.goto(CAL);
  // 5 Aug carries a daily reading in the demo seed
  await page.getByRole("gridcell", { name: /^5 Aug/ }).click();
  const panel = page.getByRole("region", { name: /What happened on 5 Aug/i });
  await expect(panel.getByText("Daily reading")).toBeVisible();
  // the areas are shown by name with the recorded 1-10 value; never a %
  await expect(panel.getByText("Physical")).toBeVisible();
  expect(await panel.innerText()).not.toMatch(/\d+\s?%/);
});

test("AR6 the calendar is not a heatmap — nothing counts days", async ({
  page,
}) => {
  await page.goto(CAL);
  const body = (await page.locator("main").innerText()).toLowerCase();
  expect(body).not.toMatch(/\b\d+ of \d+ days\b/);
  for (const word of ["streak", "days in a row", "keep it up", "perfect week"]) {
    expect(body, `calendar says "${word}"`).not.toContain(word);
  }
});

test("AR7 every log mark is styled identically — binary, not an intensity ramp", async ({
  page,
}) => {
  await page.goto(CAL);
  const dots = page.locator('[role="gridcell"] span.rounded-full');
  const n = await dots.count();
  expect(n, "no log marks rendered").toBeGreaterThan(5);
  const classes = new Set<string>();
  for (let i = 0; i < n; i++) {
    classes.add((await dots.nth(i).getAttribute("class")) ?? "");
  }
  expect(
    classes.size,
    `log marks use ${classes.size} different styles — is one of them an intensity?`,
  ).toBe(1);
});

test("AR8 the list view shows every artefact, newest first, and filters", async ({
  page,
}) => {
  // Counts are no longer frozen: artefacts are really saveable now, so another
  // gate (T2) legitimately adds one. The claims still hold — every artefact is
  // listed, newest first, and the filter narrows — they just can't be spelled
  // as a hard-coded 10 any more.
  await page.goto(LIST);
  const items = page.locator("ul > li[id^='a-']");
  const total = await items.count();
  expect(total, "the ten seeded artefacts at least").toBeGreaterThanOrEqual(10);

  // newest first, checked between two seeded artefacts whose order is known
  const ids = await items.evaluateAll((els) => els.map((e) => e.id));
  expect(ids).toContain("a-sleep-thought-5");
  expect(ids.indexOf("a-sleep-thought-5")).toBeLessThan(
    ids.indexOf("a-sleep-thought-1"),
  );

  await page.goto(`${LIST}&kind=thought_record`);
  const filtered = await page.locator("ul > li[id^='a-']").count();
  expect(filtered, "the five seeded thought records at least").toBeGreaterThanOrEqual(5);
  expect(filtered, "the filter actually narrows").toBeLessThan(total);
});

test("AR9 no critical or serious accessibility violations, both views", async ({
  page,
}) => {
  for (const route of [CAL, LIST]) {
    await page.goto(route);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    const bad = results.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    );
    if (bad.length) {
      console.error(
        `${route}\n` +
          bad.map((v) => `${v.impact}: ${v.id} — ${v.help}`).join("\n"),
      );
    }
    expect(bad, `${route} has a11y violations`).toHaveLength(0);
  }
});

// ── Analysis view (docs/PROPOSAL-ANALYSIS.md) ───────────────────────────────

const ANALYSIS = "/analysis?view=analysis";

test("AN1 every finding states its sample size", async ({ page }) => {
  await page.goto(ANALYSIS);
  const cards = page.locator("main article");
  const n = await cards.count();
  expect(n, "no findings rendered").toBeGreaterThan(3);
  for (let i = 0; i < n; i++) {
    await expect(
      cards.nth(i).getByText(/^n = \d+$/),
      `finding ${i} renders without an n`,
    ).toBeVisible();
  }
});

test("AN2 a metric that did not move is reported, not omitted", async ({
  page,
}) => {
  await page.goto(ANALYSIS);
  // Sleep is 7.50 -> 7.60 in the seed, inside the flat threshold. Silence
  // would read as "no data".
  //
  // Deliberately NOT Deep work, even though it is the flatter example: the
  // goals gates now WRITE through the store, and G4/G10 both set Deep work.
  // A gate that reads a value another gate mutates is testing the run order.
  // Sleep and Screen time are the two nothing writes to.
  await expect(page.getByText("Sleep has not moved.")).toBeVisible();
});

test("AN3 the gap in the data is always shown", async ({ page }) => {
  await page.goto(ANALYSIS);
  await expect(
    page.getByText(/\d+ of \d+ sessions have not been analysed/),
  ).toBeVisible();
  await expect(page.getByText("What this cannot tell you")).toBeVisible();
  await expect(page.getByText(/None of these are causes/)).toBeVisible();
});

test("AN4 no advice and no praise anywhere on the screen", async ({ page }) => {
  await page.goto(ANALYSIS);
  const body = (await page.locator("main").innerText()).toLowerCase();
  for (const banned of [
    "you should", "well " + "done", "keep " + "it up", "great work",
    "congratulations", "on track", "proud",
  ]) {
    expect(body, `analysis says "${banned}"`).not.toContain(banned);
  }
});

test("AN5 a co-occurrence is never phrased as a cause", async ({ page }) => {
  await page.goto(ANALYSIS);
  const co = page.locator("main article", { hasText: "Together" });
  if ((await co.count()) > 0) {
    await expect(co.first().getByText(/not a cause/)).toBeVisible();
  }
});

test("AN6 the view is reachable from the toggle and axe-clean", async ({
  page,
}) => {
  await page.goto(CAL);
  // scoped to the tab row: the rail also has an "Analysis" link
  await page
    .getByRole("navigation", { name: "Analysis" })
    .getByRole("link", { name: "Findings" })
    .click();
  await expect(page).toHaveURL(/view=analysis/);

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
