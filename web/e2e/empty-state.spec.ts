import { test, expect } from "@playwright/test";

/**
 * The EMPTY world (docs/PLAN-EMPTY-STATE.md §2).
 *
 * This spec runs against its own server (port 3101, BETTER_ME_SEED=empty) with
 * a blank database, isolated from the seeded gates. The claim: a fresh tester
 * with nothing tracked sees honest emptiness — "nothing yet", n = 0 — never a
 * fabricated zero, never a score, and never a crash. Every screen still carries
 * the safety net.
 */

const SCREENS = [
  "/first-run",
  "/goals",
  "/goals/log",
  "/plans",
  "/do",
  "/meditate/analysis",
  "/sessions/analysis",
  "/artefacts?view=calendar",
  "/artefacts?view=analysis",
];

test("ES1 every screen renders in the empty world", async ({ page }) => {
  for (const s of SCREENS) {
    const res = await page.goto(s);
    expect(res?.status(), `${s} did not render`).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
});

test("ES2 the safety net is present even with no data", async ({ page }) => {
  for (const s of SCREENS) {
    const res = await page.goto(s);
    const html = (await res!.text()).toLowerCase();
    expect(html, `${s}: no crisis link`).toContain('data-testid="crisis-link"');
    await expect(page.getByTestId("safety-disclaimer")).toBeVisible();
  }
});

test("ES3 goals and log say plainly there is nothing yet", async ({ page }) => {
  await page.goto("/goals");
  await expect(page.getByText("Nothing tracked yet")).toBeVisible();
  // no "four areas" language when there are zero areas
  await expect(page.getByText(/Select one or more to look inside/)).toHaveCount(0);

  await page.goto("/goals/log");
  await expect(page.getByText(/No habits to log yet/)).toBeVisible();
});

test("ES4 analysis states n = 0 rather than inventing a result", async ({
  page,
}) => {
  await page.goto("/artefacts?view=analysis");
  const body = (await page.locator("main").innerText()).toLowerCase();
  // with no sessions the whole artefacts page short-circuits to this, for every
  // view — an honest "nothing here", not a fabricated analysis.
  expect(body).toContain("nothing captured yet");
  // and no fake percentages dressed up as findings
  expect(body).not.toMatch(/\b\d+%/);
});

test("ES5 nothing anywhere fabricates a zero or a score", async ({ page }) => {
  for (const s of ["/", "/do", "/goals"]) {
    await page.goto(s);
    const body = (await page.locator("main").innerText()).toLowerCase();
    // the empty world must not claim "0 of 30 days" or similar — absent is a
    // dash or a plain sentence, never a zero styled as a shortfall.
    expect(body, `${s} shows a bare "0 of N"`).not.toMatch(/\b0 of \d+\b/);
    // the G8 gamification words. ("keeps no score" is a legitimate refusal on
    // /do, so "score" is not banned — only the achievement vocabulary is.)
    for (const banned of ["streak", "well done", "keep it up", "great work"]) {
      expect(body, `${s} says "${banned}"`).not.toContain(banned);
    }
  }
});

test("ES6 a habit created in first-run persists and shows up to log", async ({
  page,
}) => {
  // Runs last: it is the only empty-world test that writes, so it cannot
  // disturb the "is empty" assertions above (the server wipes the db per run).
  await page.goto("/first-run");

  // keep the four areas
  await page.getByRole("button", { name: /Use these four/ }).click();
  await expect(page.getByRole("button", { name: /Using these four/ })).toBeVisible();

  // name it and create
  await page.getByLabel("What is it?").fill("Evening walk");
  await page.getByRole("button", { name: "A length of time" }).click();
  await page.getByRole("button", { name: "Create it" }).click();

  // no error, and the form flips to "Add another"
  await expect(page.getByText(/Not saved/)).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: /Add another/ }),
  ).toBeVisible();

  // it is really in the store: the logger now offers it
  await page.goto("/goals/log");
  await expect(page.getByText("Evening walk")).toBeVisible();
});

test("ES7 Habits lists what's tracked and can add a new habit", async ({
  page,
}) => {
  // Also a writer; order after ES6 doesn't matter to it since it checks its
  // own added habit by name, not a total count.
  await page.goto("/goals");
  await expect(
    page.getByRole("heading", { name: "What you're tracking" }),
  ).toBeVisible();

  // Adding now happens on its own management screen (the same "Edit / add"
  // pattern routines already use), not inline on the Habits screen. By this
  // point ES6 has already added one habit, so the link reads "Edit / add"
  // rather than "Add a habit" — either way it goes to /goals/habits.
  await page.getByRole("link", { name: /Add a habit|Edit \/ add/ }).click();
  await expect(page).toHaveURL(/\/goals\/habits/);
  await page.getByRole("button", { name: "Add a habit" }).click();
  await page.getByLabel("What is it?").fill("Stretching");
  await page.getByRole("button", { name: "Create it" }).click();

  // The row here is a link naming the habit plus its logged count in one
  // string ("Stretching · 0 logged"), not bare text.
  await expect(page.getByRole("link", { name: /^Stretching/ })).toBeVisible();

  // and it's really in the store: back on the Habits screen it shows too
  await page.goto("/goals");
  await expect(page.getByText("Stretching", { exact: true })).toBeVisible();
});

test("ES8 Goals states plainly that nothing is recorded", async ({ page }) => {
  await page.goto("/plans");
  await expect(page.getByText("No goals recorded.")).toBeVisible();
  await expect(page.getByText("No open short-term goals recorded.")).toBeVisible();
  const main = await page.locator("main").innerText();
  expect(main).not.toMatch(/\d\s*%/);
});
