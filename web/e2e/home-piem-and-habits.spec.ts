import { test, expect } from "@playwright/test";

/**
 * Gates for three small fixes to the reduced-nav landings:
 *
 *  1. today's PIEM read is on Home too, not just Habits/Track
 *  2. logging a metric a second time in a day is never blocked
 *
 * "Habits lists what's tracked and can add a new one" lives in
 * empty-state.spec.ts instead: adding a habit here would permanently grow the
 * shared demo DB's metric count past 7, breaking every other gate's
 * `/of 7 answered/` assumption. The empty world is disposable per run.
 */

test("Home shows the PIEM summary view, with a toggle to log today's read", async ({
  page,
}) => {
  await page.goto("/");
  // default: read-only summary, not the entry form
  await expect(
    page.getByText("How the areas are reading"),
  ).toBeVisible();
  await expect(page.getByText("Today's quick read")).not.toBeVisible();

  // toggle in: the entry form appears
  await page.getByRole("button", { name: "Log today's read" }).click();
  await expect(page.getByText("Today's quick read")).toBeVisible();
  await expect(
    page.getByRole("spinbutton", { name: "Physical, 1 to 10" }),
  ).toBeVisible();

  // toggle back out: the summary returns
  await page.getByRole("button", { name: "Back to the summary view" }).click();
  await expect(
    page.getByText("How the areas are reading"),
  ).toBeVisible();
});

test("a metric already logged today can be logged again", async ({
  page,
}) => {
  await page.goto("/goals/log");
  // log Gym once first, so the row has today's entry to log again against
  // Scope to Gym's own row. Other metrics may also have today's entry (and so
  // their own "log again"), which made a page-wide locator ambiguous — the
  // claim here is about one metric, so the assertion should be too.
  const gymRow = page.locator("li,tr,div").filter({
    has: page.getByRole("spinbutton", { name: "Gym value" }),
  }).last();
  await page.getByRole("spinbutton", { name: "Gym value" }).fill("30");
  await expect(gymRow.getByRole("button", { name: /log again/i })).toBeVisible();

  await gymRow.getByRole("button", { name: /log again/i }).click();
  await expect(
    gymRow.getByRole("button", { name: /log again \(2 today\)/i }),
  ).toBeVisible();
});
