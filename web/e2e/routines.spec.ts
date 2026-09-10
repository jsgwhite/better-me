import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * Routines — the builder and (below) the runner. Demo world seeds the two
 * default routines, so the builder always has something to show and the runner
 * has a routine to walk. Each test is one machine-checkable claim.
 */

test("R1 a routine built in the builder persists across a reload", async ({ page }) => {
  await page.goto("/goals/routines");
  const names = () => page.locator("input[id^='name-']");

  const before = await names().count();
  await page.getByRole("button", { name: "Add a blank routine" }).click();
  await expect(names()).toHaveCount(before + 1);

  // it is really in the store, not just local state
  await page.reload();
  await expect(names()).toHaveCount(before + 1);

  // clean up so the demo world doesn't accumulate blanks across runs
  await page
    .getByRole("button", { name: "Delete routine" })
    .last()
    .click();
  await page.getByRole("button", { name: "Yes, delete" }).click();
  await expect(names()).toHaveCount(before);
});

test("R2 the builder has no critical or serious a11y violations", async ({ page }) => {
  await page.goto("/goals/routines");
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
