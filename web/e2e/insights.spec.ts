import { test, expect } from "@playwright/test";

/**
 * Insights e2e tests
 *
 * Tests the InsightCapture island integrated at the meditation pause.
 * Verifies that notes saved during meditation persist to the Home view,
 * and that Skip correctly prevents note persistence.
 */

test("IN1 a note kept at the meditation pause persists to Home", async ({
  page,
}) => {
  const note = `kitchen phone experiment ${Date.now()}`;

  await page.goto("/meditate?fast=1");
  await page.getByRole("button", { name: "3 min" }).click();
  await page.getByRole("button", { name: "Begin" }).click();
  await page.getByRole("button", { name: "Pause" }).click();

  await page.getByLabel("What came up?").fill(note);
  await page.getByRole("button", { name: "Save" }).click();

  await expect(page.getByText(/Saved — it will sit in the day.s record/i)).toBeVisible();

  await page.goto("/");
  await expect(page.getByText(note)).toBeVisible();
});

test("IN2 skip at the pause keeps nothing", async ({ page }) => {
  const note = `skip test ${Date.now()}`;

  await page.goto("/meditate?fast=1");
  await page.getByRole("button", { name: "3 min" }).click();
  await page.getByRole("button", { name: "Begin" }).click();
  await page.getByRole("button", { name: "Pause" }).click();

  await page.getByLabel("What came up?").fill(note);
  await page.getByRole("button", { name: "Skip" }).click();

  await page.goto("/");
  await expect(page.getByText(note)).toHaveCount(0);
});

test("IN3 raising an issue at the meditation pause creates a goal", async ({
  page,
}) => {
  const issue = `late-night scrolling ${Date.now()}`;

  await page.goto("/meditate?fast=1");
  await page.getByRole("button", { name: "3 min" }).click();
  await page.getByRole("button", { name: "Begin" }).click();
  await page.getByRole("button", { name: "Pause" }).click();

  // the pause chooser: Note (default) / Issue / Habit
  await page.getByRole("button", { name: "Issue", exact: true }).click();
  await page.getByLabel("Name the issue").fill(issue);
  await page.getByRole("button", { name: "Raise it" }).click();
  await expect(page.getByText(/Raised — it is a goal now/i)).toBeVisible();

  // it is a real goal now — an unmeasured one — on the Habits screen
  await page.goto("/goals");
  await expect(page.getByRole("link", { name: issue })).toBeVisible();
});
