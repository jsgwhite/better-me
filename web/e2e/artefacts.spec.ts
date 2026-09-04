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

const CAL = "/artefacts?view=calendar";
const LIST = "/artefacts?view=list";

test("AR1 the route renders and opens on the busiest month", async ({ page }) => {
  const res = await page.goto("/artefacts");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Artefacts");
  // August holds 4 sessions, 4 artefacts and 29 logged days; September holds
  // only the stray transcript, and "today" (1 Sep) is empty.
  await expect(
    page.getByRole("heading", { level: 2, name: "August 2026" }),
  ).toBeVisible();
});

test("AR2 /timeline redirects into the calendar", async ({ page }) => {
  await page.goto("/timeline");
  await expect(page).toHaveURL(/\/artefacts\?view=calendar$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Artefacts");
});

test("AR3 a session mark reveals its detail and a link into the session", async ({
  page,
}) => {
  await page.goto(CAL);
  const mark = page.getByRole("button", { name: /Session 4 on 11 Aug/ });
  await expect(mark).toBeVisible();

  // keyboard, not just hover — focus must reveal the same content
  await mark.focus();
  const card = page.getByRole("group", { name: /Session 4 on 11 Aug/ });
  await expect(card).toBeVisible();
  await expect(card.getByText(/mood 6 → 7/)).toBeVisible();
  await expect(card.getByRole("link", { name: "↗ Open" })).toHaveAttribute(
    "href",
    "/sessions/sleep-session-4",
  );
});

test("AR4 a logged day reveals a real sparkline, labelled with values", async ({
  page,
}) => {
  await page.goto(CAL);
  // 5 Aug is a log-only day in the fixtures
  await page.getByRole("button", { name: /Logged metrics on 5 Aug/ }).focus();
  const card = page.getByRole("group", { name: /Logged metrics on 5 Aug/ });
  await expect(card).toBeVisible();
  const chart = card.getByRole("img").first();
  await expect(chart).toBeVisible();
  const label = await chart.getAttribute("aria-label");
  expect(label, "sparkline has no aria-label").toBeTruthy();
  expect(label!, "aria-label carries no values").toMatch(/\d/);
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
  await page.goto("/artefacts?view=calendar&month=2026-09");
  await page.getByRole("button", { name: /Transcript captured 3 Sep/ }).focus();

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
  await page.goto("/artefacts?view=calendar&month=2026-09");
  await page.getByRole("button", { name: /Transcript captured 3 Sep/ }).focus();
  await page.getByRole("button", { name: "Read aloud" }).click();
  await expect(page.getByRole("button", { name: "Read aloud" })).toBeVisible({
    timeout: 3000,
  });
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
  const dots = page.locator("button[aria-label^='Logged metrics on'] > span");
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
  await page.goto(LIST);
  const items = page.locator("ul > li[id^='a-']");
  await expect(items).toHaveCount(10);
  // newest first: 18 Aug (thought 5) leads
  await expect(items.first()).toHaveAttribute("id", "a-sleep-thought-5");

  await page.goto(`${LIST}&kind=thought_record`);
  await expect(page.locator("ul > li[id^='a-']")).toHaveCount(5);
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
