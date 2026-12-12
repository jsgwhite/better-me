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

test("R1b 'Roughly when' survives a reload and can be cleared", async ({ page }) => {
  await page.goto("/goals/routines");
  await page.getByRole("button", { name: "Add a blank routine" }).click();
  try {
    const time = page.getByLabel("Roughly when").last();
    await expect(time).toHaveValue("");

    // wait for the save itself (the blur starts it in a transition, so
    // networkidle can settle before the POST goes out on a slow runner)
    await time.fill("18:45");
    let saved = page.waitForResponse((r) => r.request().method() === "POST");
    await time.blur();
    await saved;
    await expect(time).toHaveValue("18:45");
    await page.reload();
    await expect(page.getByLabel("Roughly when").last()).toHaveValue("18:45");

    // blank clears it
    await page.getByLabel("Roughly when").last().fill("");
    saved = page.waitForResponse((r) => r.request().method() === "POST");
    await page.getByLabel("Roughly when").last().blur();
    await saved;
    await page.reload();
    await expect(page.getByLabel("Roughly when").last()).toHaveValue("");
  } finally {
    // clean up even on failure, so "New routine" never leaks into later specs
    // (only if the last routine is the blank one this test added)
    await page.goto("/goals/routines");
    if ((await page.locator("input[id^='name-']").last().inputValue()) === "New routine") {
      await page.getByRole("button", { name: "Delete routine" }).last().click();
      await page.getByRole("button", { name: "Yes, delete" }).click();
    }
  }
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

test("R3 the runner walks a routine to a recap that scores nothing", async ({ page }) => {
  await page.goto("/goals/routines");
  await page.getByRole("link", { name: "Run" }).first().click();
  await expect(page).toHaveURL(/\/goals\/routines\/[\w-]+\/run(\?.*)?$/);

  // a step header for the routine's steps
  await expect(page.getByRole("navigation", { name: "Routine steps" })).toBeVisible();

  // every step is skippable — skip through to the recap
  for (let i = 0; i < 8; i++) {
    if (await page.getByText("That is the routine.").count()) break;
    await page.getByRole("button", { name: "Skip" }).first().click();
  }
  await expect(page.getByText("That is the routine.")).toBeVisible();

  // the recap scores nothing: no gamification word, no "n / m" fraction
  const recap = (await page.locator("main, body").first().innerText()).toLowerCase();
  for (const w of ["well done", "keep it up", "streak", "score"]) {
    expect(recap).not.toContain(w);
  }
  expect(recap).not.toMatch(/\b\d+\s*\/\s*\d+\b/);
  await expect(page.getByRole("link", { name: "Back to routines" })).toBeVisible();
});
