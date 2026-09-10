import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * Gates for /goals/analysis — the correlation screen (docs/PLAN-PIEM-METRIC.md
 * §8c). Runs in the DEMO world, whose sample readings are built to track the
 * seeded habits, so there is a real relationship to render. Each test is one
 * machine-checkable claim.
 */

const ROUTE = "/goals/analysis";
const physical = 'section[aria-labelledby="area-physical"]';

test("PA1 the route renders with its heading", async ({ page }) => {
  const res = await page.goto(ROUTE);
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your areas");
  // the correlation stack is still here, now as a section within the page
  await expect(
    page.getByRole("heading", { name: "What moves with your read of the day" }),
  ).toBeVisible();
});

test("PA2 each area states its n, and nothing is rendered as a percentage", async ({
  page,
}) => {
  await page.goto(ROUTE);
  // every area section names how many days it is built on
  await expect(page.getByText(/n = \d+ recorded days?/).first()).toBeVisible();
  // a position/rank is never a percentage
  const body = await page.locator("main").innerText();
  expect(body).not.toMatch(/\d+\s?%/);
});

test("PA3 Physical carries a real relationship with Sleep, stating n", async ({
  page,
}) => {
  await page.goto(ROUTE);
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
  await page.goto(ROUTE);
  const section = page.locator(physical);
  await section.getByText("Show the numbers").click();
  const rows = section.locator("table tbody tr");
  expect(await rows.count()).toBeGreaterThan(0);
});

test("PA5 the areas page links here", async ({ page }) => {
  await page.goto("/goals");
  const link = page.locator("main").getByRole("link", { name: "Analyse" });
  await link.click();
  await expect(page).toHaveURL(/\/goals\/analysis$/);
});

test("PA6 no causal language anywhere on the page", async ({ page }) => {
  await page.goto(ROUTE);
  const body = (await page.locator("main").innerText()).toLowerCase();
  for (const word of ["because", "caused", "improves", "makes you"]) {
    expect(body, `analysis says "${word}"`).not.toContain(word);
  }
});

test("PA7 no critical or serious accessibility violations", async ({ page }) => {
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
