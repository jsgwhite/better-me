import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * Gates for the CBT session screens (Phase 2).
 *
 * Same rule as the goals harness: each test is a machine-checkable claim, and
 * each has been mutation-tested — see loops/verify_gates.sh. A gate that has
 * never been shown to fail is decoration.
 */

test("S1 sessions list renders with a real session", async ({ page }) => {
  const res = await page.goto("/sessions");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sessions");
  await expect(page.getByRole("link", { name: /Session \d/ }).first()).toBeVisible();
});

test("S2 sessions is reachable from the Self talk landing", async ({ page }) => {
  // /sessions is deliberately NOT a rail entry: the rail is three places, and
  // "Self talk" opens a landing whose View step IS the session list — there
  // is no separate list screen to navigate to any more.
  await page.goto("/");
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Self talk" })
    .click();
  await expect(page).toHaveURL(/\/sessions\/landing$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Self talk",
  );
  await expect(page.getByRole("link", { name: /Session \d/ }).first()).toBeVisible();

  // The landing reads the store, so a session wrapped up a moment ago is here
  // too — it used to read the fixtures, and only /sessions saw a real session.
  const onList = await page.goto("/sessions").then(() =>
    page.getByRole("link", { name: /Session \d/ }).count(),
  );
  await page.goto("/sessions/landing");
  await expect(page.getByRole("link", { name: /Session \d/ })).toHaveCount(onList);
});

test("S3 list drills into a session detail — the same shell for any session", async ({
  page,
}) => {
  // There is one detail page now, off the store. It used to be two: fixture
  // sessions got the full render and a real (live) session fell through to a
  // four-line fallback, so this had to reach for .last() to find a seeded one.
  // The newest session — live or seeded — gets the same shell.
  await page.goto("/sessions");
  await page.getByRole("link", { name: /Session \d/ }).first().click();
  await expect(page).toHaveURL(/\/sessions\/[\w-]+$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Session");
  await expect(
    page.getByRole("heading", { name: "Raised during this session" }),
  ).toBeVisible();

  // and the CBT rubric still renders for a session that actually has a phase
  await page.goto("/sessions");
  await page.getByRole("link", { name: /Session \d/ }).last().click();
  await expect(page.getByText("Session shape")).toBeVisible();
});

/**
 * The honesty gates. These encode product constraints that would otherwise be
 * comments nobody enforces.
 */

test("S4 every chart states its n and offers the raw numbers", async ({ page }) => {
  // The dashboard moved to /sessions/analysis with the topic map.
  await page.goto("/sessions/analysis");
  const dash = page.locator("section[aria-labelledby='dash-h']");
  // A trend drawn from 5 points is not a trend unless it says so.
  await expect(dash.getByText(/n = \d+ of \d+/)).toBeVisible();
  const details = dash.getByText("Show the numbers");
  await expect(details).toBeVisible();
  await details.click();
  await expect(dash.getByRole("table")).toBeVisible();
});

test("S5 an unrated thought record never shows a fabricated delta", async ({ page }) => {
  // Fixtures include one thought record with no intensityAfter anywhere.
  // It must read "Not re-rated yet" — NOT "Average change 0.0 points", which
  // would assert something about the person's experience they never said.
  const ids = ["sleep-session-1", "sleep-session-2", "sleep-session-3",
               "sleep-session-4", "sleep-session-5", "sleep-session-6"];
  let found = false;
  for (const id of ids) {
    await page.goto(`/sessions/${id}`);
    if (await page.getByText("Not re-rated yet").count()) {
      found = true;
      // and it must not simultaneously claim a zero change
      await expect(page.getByText("Average change 0.0 points")).toHaveCount(0);
      break;
    }
  }
  expect(found, "no unrated thought record found in fixtures").toBe(true);
});

test("S6 no diagnostic or clinical language in session content", async ({ page }) => {
  await page.goto("/sessions/sleep-session-3");

  /*
   * Scope to <main>, NOT <body>.
   *
   * The first version scanned the whole page and flagged the safety
   * disclaimer in the left rail — "This is AI, not a therapist. It cannot
   * diagnose or treat." That sentence is the guardrail, and a gate that
   * demands its deletion is measuring the wrong thing. Exactly the Phase-0
   * honesty-lint bug, repeated.
   *
   * The claim being tested is "the app does not describe the USER in clinical
   * terms", so the assertion belongs on the content region.
   */
  const body = (await page.locator("main").innerText()).toLowerCase();
  for (const word of ["diagnos", "disorder", "symptom", "patient", "treatment", "therapist"]) {
    expect(body, `found clinical term "${word}" in session content`).not.toContain(word);
  }
});

test("S6b the safety disclaimer is present and not removable", async ({ page }) => {
  // The counterpart to S6: the words that must NEVER disappear.
  await page.goto("/sessions/sleep-session-3");
  const nav = await page.locator("nav").innerText();
  expect(nav.toLowerCase()).toContain("not a therapist");
  await expect(page.getByRole("link", { name: /get real help/i })).toBeVisible();
});

test("S7 no gamification language on session screens", async ({ page }) => {
  for (const url of ["/sessions", "/sessions/sleep-session-3"]) {
    await page.goto(url);
    const body = (await page.locator("body").innerText()).toLowerCase();
    for (const word of ["streak", "badge", "points earned", "level up", "you lost"]) {
      expect(body, `found "${word}" on ${url}`).not.toContain(word);
    }
  }
});

test("S8 session pages have no critical or serious a11y violations", async ({ page }) => {
  for (const url of ["/sessions", "/sessions/sleep-session-3"]) {
    await page.goto(url);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    const bad = results.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    );
    if (bad.length) {
      console.error(url, bad.map((v) => `${v.impact}: ${v.id} — ${v.help}`).join("\n"));
    }
    expect(bad, `a11y violations on ${url}`).toHaveLength(0);
  }
});

test("S9 charts carry a text alternative, not colour alone", async ({ page }) => {
  await page.goto("/sessions/analysis");
  const chart = page.getByRole("img", { name: /mood at end of session/i });
  await expect(chart).toBeVisible();
  const label = await chart.getAttribute("aria-label");
  // the label must contain the actual values, not just say "a chart"
  expect(label).toMatch(/session \d+: \d+ out of 10/i);
});
