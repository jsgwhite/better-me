import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * Gates for /sessions/analysis — the topic map + the migrated dashboard.
 *
 * Scaffold: topic extraction has run on one real transcript plus two sample
 * sessions. Each test is one machine-checkable claim, same rule as the others.
 */

test("A1 the analysis route renders with its heading", async ({ page }) => {
  const res = await page.goto("/sessions/analysis");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Session analysis",
  );
});

test("A2 the rail reaches it via the Self talk landing", async ({ page }) => {
  await page.goto("/");
  // The rail merged to one group: "Self talk" opens the landing page, whose
  // Analyse link is /sessions/analysis.
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Self talk" })
    .click();
  await expect(page).toHaveURL(/\/sessions\/landing$/);

  await page.getByRole("link", { name: "Analyse" }).click();
  await expect(page).toHaveURL(/\/sessions\/analysis$/);
});

test("A3 the topic map states its n and carries real values in its label", async ({
  page,
}) => {
  await page.goto("/sessions/analysis");
  const section = page.locator("section[aria-labelledby='topics-h']");
  // the honesty caption: analysed vs total, never hidden
  await expect(
    section.getByText(/n = \d+ of \d+ sessions analysed/),
  ).toBeVisible();
  const svg = section.getByRole("img");
  const label = await svg.getAttribute("aria-label");
  expect(label, "topic map has no aria-label").toBeTruthy();
  // the label carries the counts, not just "a chart"
  expect(label!).toMatch(/\d+ session/);
  expect(label!).toMatch(/mention/);
});

test("A4 the topic map's numbers are available as a table", async ({ page }) => {
  await page.goto("/sessions/analysis");
  const section = page.locator("section[aria-labelledby='topics-h']");
  await section.getByText("Show the numbers").click();
  const rows = section.locator("table tbody tr");
  expect(await rows.count()).toBeGreaterThan(2);
  // "the worry about work" recurs across sessions 2, 4 and 5
  await expect(
    section.getByRole("row", { name: /worry about work/i }),
  ).toContainText("2, 4, 5");
});

test("A5 a point can be reacted to, and unrated stays distinct from low", async ({
  page,
}) => {
  await page.goto("/sessions/analysis");
  const insight = page.locator("section[aria-labelledby='insight-h']");
  await expect(insight.getByText(/none reacted to yet/i)).toBeVisible();

  const firstItem = insight.locator("li").first();
  const lands = firstItem.getByRole("button", { name: "Yes, that lands" });
  await lands.click();
  await expect(lands).toHaveAttribute("aria-pressed", "true");

  // caption now reflects one landed AND that the rest are simply not reacted to
  await expect(insight.getByText(/1 landed/)).toBeVisible();
  await expect(insight.getByText(/not reacted to/)).toBeVisible();

  // toggling off returns it to unrated, not to a low score
  await lands.click();
  await expect(lands).toHaveAttribute("aria-pressed", "false");
  await expect(insight.getByText(/none reacted to yet/i)).toBeVisible();
});

test("A6 /sessions is just the list now and links to analysis", async ({
  page,
}) => {
  await page.goto("/sessions");
  await expect(page.locator("section[aria-labelledby='dash-h']")).toHaveCount(0);
  // scope to the page body — the rail also has an "Analysis" link
  await expect(
    page.locator("main").getByRole("link", { name: "Analysis" }),
  ).toBeVisible();
});

test("A7 a session with a real transcript shows it, attributed honestly", async ({
  page,
}) => {
  await page.goto("/sessions/sleep-session-5");
  await expect(
    page.getByRole("heading", { name: /Transcript & topics/i }),
  ).toBeVisible();
  // open the transcript <details> and check its body text
  await page.locator("summary", { hasText: /Transcript ·/ }).click();
  await expect(page.locator("details p").first()).toContainText(
    "leaving my phone in the kitchen",
  );
  // extraction attribution is shown and says it was the parent, not a fake model
  await expect(page.getByText(/extracted by · parent/i)).toBeVisible();
});

test("A8 a transcribed session without a captured transcript says so", async ({
  page,
}) => {
  await page.goto("/sessions/sleep-session-2");
  await expect(
    page.getByText(/Transcript not captured in this scaffold/i),
  ).toBeVisible();
  await expect(page.getByText(/sample · sample\/hand-authored/i)).toBeVisible();
});

test("A9 no critical or serious a11y violations, before and after a reaction", async ({
  page,
}) => {
  await page.goto("/sessions/analysis");
  const scan = async (stage: string) => {
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    const bad = results.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    );
    if (bad.length) {
      console.error(stage, bad.map((v) => `${v.impact}: ${v.id}`).join("\n"));
    }
    expect(bad, `a11y violations (${stage})`).toHaveLength(0);
  };
  await scan("idle");
  await page
    .locator("section[aria-labelledby='insight-h'] li")
    .first()
    .getByRole("button", { name: "Some" })
    .click();
  await scan("after reaction");
});
