import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * Gates for /analysis/areas and its split-out /analysis/patterns (were
 * /goals/analysis and /goals/analysis/patterns before #95)
 * (docs/PLAN-PIEM-METRIC.md §8c). Runs in the DEMO world, whose sample
 * readings are built to track the seeded habits, so there is a real
 * relationship to render. Each test is one machine-checkable claim.
 *
 * The correlation stack used to be a second section on /goals/analysis
 * itself; it moved to its own page because it only says anything once
 * there are enough recorded days, and a long page with a dead section at
 * the bottom (or, once it had data, two dense reports competing for one
 * scroll) was worse than a doorway + a destination.
 */

const ROUTE = "/analysis/areas";
const PATTERNS_ROUTE = "/analysis/patterns";
const physical = 'section[aria-labelledby="area-physical"]';

test("PA1 the route renders with its heading, and a doorway to the patterns page", async ({
  page,
}) => {
  const res = await page.goto(ROUTE);
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your areas");
  await expect(
    page.getByRole("heading", { name: "What moves with your read of the day" }),
  ).toBeVisible();
  // the demo world has enough recorded days, so the doorway is a live link
  await expect(
    page.getByRole("link", { name: "See what tends to move with it" }),
  ).toBeVisible();
});

test("PA1b the doorway leads to the patterns page", async ({ page }) => {
  await page.goto(ROUTE);
  await page.getByRole("link", { name: "See what tends to move with it" }).click();
  await expect(page).toHaveURL(/\/analysis\/patterns$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "What moves with your read of the day",
  );
});

test("PA2 each area states its n, and nothing is rendered as a percentage", async ({
  page,
}) => {
  await page.goto(PATTERNS_ROUTE);
  // every area section names how many days it is built on
  await expect(page.getByText(/n = \d+ recorded days?/).first()).toBeVisible();
  // a position/rank is never a percentage
  const body = await page.locator("main").innerText();
  expect(body).not.toMatch(/\d+\s?%/);
});

test("PA3 Physical carries a real relationship with Sleep, stating n", async ({
  page,
}) => {
  await page.goto(PATTERNS_ROUTE);
  const section = page.locator(physical);
  await expect(section).toBeVisible();
  // the sample data makes Physical track Sleep — it should be a claimed line
  const sleepLine = section.getByText(/Sleep/);
  await expect(sleepLine.first()).toBeVisible();
  // and it carries ρ and n, not a bare adjective
  await expect(section.getByText(/ρ = -?\d/).first()).toBeVisible();
  await expect(section.getByText(/n = \d/).first()).toBeVisible();
});

test("PA4 the numbers behind a claim are available as a table", async ({
  page,
}) => {
  await page.goto(PATTERNS_ROUTE);
  const section = page.locator(physical);
  await section.getByText("Show the numbers").click();
  const rows = section.locator("table tbody tr");
  expect(await rows.count()).toBeGreaterThan(0);
});

test("PA5 the areas page links here", async ({ page }) => {
  await page.goto("/goals");
  const link = page.locator("main").getByRole("link", { name: "Analyse" });
  await link.click();
  await expect(page).toHaveURL(/\/analysis\/areas$/);
});

test("PA6 no causal language anywhere on either page", async ({ page }) => {
  for (const route of [ROUTE, PATTERNS_ROUTE]) {
    await page.goto(route);
    const body = (await page.locator("main").innerText()).toLowerCase();
    for (const word of ["because", "caused", "improves", "makes you"]) {
      expect(body, `${route} says "${word}"`).not.toContain(word);
    }
  }
});

test("PA7 no critical or serious accessibility violations, on either page", async ({
  page,
}) => {
  for (const route of [ROUTE, PATTERNS_ROUTE]) {
    await page.goto(route);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    const bad = results.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    );
    if (bad.length) {
      console.error(`${route}:\n` + bad.map((v) => `${v.impact}: ${v.id} — ${v.help}`).join("\n"));
    }
    expect(bad, route).toHaveLength(0);
  }
});
