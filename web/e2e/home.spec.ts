import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * Gates for the home overview (docs/UI-HOME.md §2).
 *
 * Home is a report, not a coach. Each test is one machine-checkable claim about
 * that: every number carries its denominator or a date, the topic caption
 * states its n, and nothing on the page reads as a score.
 */

test("HP1 renders with its own heading and the honesty line", async ({
  page,
}) => {
  const res = await page.goto("/");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Home");
  await expect(page.getByText(/Nothing here is a target/i)).toBeVisible();
});

test("HP2 the days tile carries its denominator", async ({ page }) => {
  await page.goto("/");
  // "29" alone is meaningless; "of the last 30 days" is the fact.
  await expect(page.getByText(/of the last 30 days/i).first()).toBeVisible();
});

test("HP3 the topic block states its sample size before the list", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByText(/n = \d+ of \d+ sessions analysed/)).toBeVisible();
});

test("HP4 recurring topics name sessions as ordinals, never as a fraction", async ({
  page,
}) => {
  await page.goto("/");
  const section = page
    .locator("section")
    .filter({ hasText: "What keeps coming up" });
  await expect(section.getByText(/sessions? \d+(, \d+)*/).first()).toBeVisible();
  // a fraction of sessions would be a score
  await expect(section.getByText(/\b\d+\s*\/\s*\d+\b/)).toHaveCount(0);
});

test("HP5 the full-flow call to action links to /flow", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("link", { name: "Start the full flow" }),
  ).toHaveAttribute("href", "/flow");
});

test("HP6 the rail reaches Do the work and marks it current", async ({ page }) => {
  await page.goto("/");
  // The rail is grouped by intent now: "Full flow" was a route, "Do the work"
  // is the place you go to run one.
  const railLink = page
    .getByRole("navigation")
    .getByRole("link", { name: /Do the work/ });
  await railLink.click();
  await expect(page).toHaveURL(/\/do$/);
  await expect(railLink).toHaveAttribute("aria-current", "page");

  // and the flow is still one click from there
  await expect(
    page.getByRole("link", { name: "Start the full flow" }),
  ).toHaveAttribute("href", "/flow");
});

test("HP7 no praise or streak language on the page", async ({ page }) => {
  await page.goto("/");
  const body = (await page.locator("main").innerText()).toLowerCase();
  for (const word of [
    "streak",
    "well done",
    "keep it up",
    "great job",
    "days in a row",
    "welcome back",
  ]) {
    expect(body, `home says "${word}"`).not.toContain(word);
  }
});

test("HP8 no critical or serious accessibility violations", async ({ page }) => {
  await page.goto("/");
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
