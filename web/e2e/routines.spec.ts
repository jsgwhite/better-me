import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * Routines — the builder and (below) the runner. Demo world seeds the two
 * default routines, so the builder always has something to show and the runner
 * has a routine to walk. Each test is one machine-checkable claim.
 */

test("R1 a routine built in the builder persists across a reload", async ({ page }) => {
  await page.goto("/goals/routines");
  const runs = () => page.locator("main").getByRole("link", { name: "Run" });

  const before = await runs().count();
  await page.getByRole("button", { name: "Add a blank routine" }).click();
  await expect(runs()).toHaveCount(before + 1);
  // a routine just added opens straight into its editor
  await expect(page.locator("input[id^='name-']")).toHaveCount(1);

  // it is really in the store, not just local state — and after a reload
  // every routine shows closed again
  await page.reload();
  await expect(runs()).toHaveCount(before + 1);
  await expect(page.locator("input[id^='name-']")).toHaveCount(0);

  // clean up so the demo world doesn't accumulate blanks across runs
  // by name, so a different store order can never delete a seeded routine
  await page.getByRole("button", { name: "Edit New routine", exact: true }).click();
  await page.getByRole("button", { name: "Delete routine" }).click();
  await page.getByRole("button", { name: "Yes, delete" }).click();
  await expect(runs()).toHaveCount(before);
});

test("R1b 'Roughly when' survives a reload and can be cleared", async ({ page }) => {
  await page.goto("/goals/routines");
  // after a reload every routine shows closed: reopen the blank one by name
  const reopen = () =>
    page.getByRole("button", { name: "Edit New routine", exact: true }).click();
  await page.getByRole("button", { name: "Add a blank routine" }).click();
  try {
    // a routine just added opens straight into its editor
    const time = page.getByLabel("Roughly when");
    await expect(time).toHaveValue("");

    // wait for the save itself (the blur starts it in a transition, so
    // networkidle can settle before the POST goes out on a slow runner)
    await time.fill("18:45");
    let saved = page.waitForResponse((r) => r.request().method() === "POST");
    await time.blur();
    await saved;
    await expect(time).toHaveValue("18:45");
    await page.reload();
    await reopen();
    await expect(page.getByLabel("Roughly when")).toHaveValue("18:45");

    // blank clears it
    await page.getByLabel("Roughly when").fill("");
    saved = page.waitForResponse((r) => r.request().method() === "POST");
    await page.getByLabel("Roughly when").blur();
    await saved;
    await page.reload();
    await reopen();
    await expect(page.getByLabel("Roughly when")).toHaveValue("");
  } finally {
    // clean up even on failure, so "New routine" never leaks into later specs
    await page.goto("/goals/routines");
    const edit = page.getByRole("button", { name: "Edit New routine", exact: true });
    if (await edit.count()) {
      await edit.first().click();
      await page.getByRole("button", { name: "Delete routine" }).click();
      await page.getByRole("button", { name: "Yes, delete" }).click();
    }
  }
});

test("R2 the builder has no critical or serious a11y violations, closed and open", async ({ page }) => {
  await page.goto("/goals/routines");
  const scan = async (state: string) => {
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    const bad = results.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    );
    if (bad.length) {
      console.error(state, bad.map((v) => `${v.impact}: ${v.id} — ${v.help}`).join("\n"));
    }
    expect(bad, state).toHaveLength(0);
  };

  await scan("closed");
  // the editor (name, When, steps, Delete) is scanned too, not only the cards
  await page.getByRole("button", { name: /^Edit / }).first().click();
  await expect(page.locator("input[id^='name-']")).toHaveCount(1);
  await scan("open");
});

test("R2b the Routines page states facts, never a score or a shortfall", async ({ page }) => {
  // moved here from the old Habits strip test (G1c) when the strip went (#90)
  await page.goto("/goals/routines");
  const main = page.locator("main");
  await expect(main.getByRole("link", { name: "Run" }).first()).toHaveAttribute(
    "href",
    /\/goals\/routines\/[\w-]+\/run$/,
  );
  const text = (await main.innerText()).toLowerCase();
  expect(text).not.toMatch(/\b0 of \d+\b/);
  for (const w of ["streak", "overdue", "well done", "keep it up"]) {
    expect(text).not.toContain(w);
  }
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

test("R4 Routines is reached from the rail, opens closed, expands to edit, and runs (#90)", async ({
  page,
}) => {
  await page.goto("/");
  const rail = page.getByRole("navigation").filter({ has: page.getByText("better-me") });
  await rail.getByRole("link", { name: /Routines$/ }).click();
  await expect(page).toHaveURL(/\/goals\/routines$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Routines");
  // the rail lights Routines, not Habits, even though the path is under /goals
  await expect(rail.getByRole("link", { name: /Routines$/ })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(rail.getByRole("link", { name: /Habits$/ })).not.toHaveAttribute(
    "aria-current",
    "page",
  );

  // every routine opens closed: no editor fields until Edit is pressed
  const main = page.locator("main");
  await expect(main.getByRole("heading", { name: "Point the day somewhere" })).toBeVisible();
  await expect(main.locator("input[id^='name-']")).toHaveCount(0);
  const edit = main.getByRole("button", { name: /^Edit / }).first();
  await expect(edit).toHaveAttribute("aria-expanded", "false");
  await edit.click();
  const done = main.getByRole("button", { name: "Done editing" });
  await expect(done).toHaveAttribute("aria-expanded", "true");
  await expect(main.locator("input[id^='name-']")).toHaveCount(1);
  await done.click();
  await expect(main.locator("input[id^='name-']")).toHaveCount(0);

  // edit the cue, then ONE click on Done editing closes the editor (the blur
  // save must not swallow the click), and the edit is saved
  await edit.click();
  const cue = main.locator("input[id^='anchor-']");
  const original = await cue.inputValue();
  const changed = `${original} (e2e)`.trim();
  try {
    await cue.fill(changed);
    const saved = page.waitForResponse((r) => r.request().method() === "POST");
    await main.getByRole("button", { name: /^Done editing / }).click();
    await expect(main.locator("input[id^='name-']")).toHaveCount(0);
    await saved;
    await edit.click();
    await expect(main.locator("input[id^='anchor-']")).toHaveValue(changed);
  } finally {
    // put the demo world back even if a check above failed, so a failed run
    // never leaves "(e2e)" on the seeded routine
    await page.goto("/goals/routines");
    await main.getByRole("button", { name: /^Edit / }).first().click();
    const cueAgain = main.locator("input[id^='anchor-']");
    if ((await cueAgain.inputValue()) !== original) {
      await cueAgain.fill(original);
      const restored = page.waitForResponse((r) => r.request().method() === "POST");
      await main.getByRole("button", { name: /^Done editing / }).click();
      await restored;
    } else {
      await main.getByRole("button", { name: /^Done editing / }).click();
    }
    await expect(main.locator("input[id^='name-']")).toHaveCount(0);
  }

  // and running one still works from here
  await main.getByRole("link", { name: "Run" }).first().click();
  await expect(page).toHaveURL(/\/goals\/routines\/[\w-]+\/run(\?.*)?$/);
  await expect(page.getByRole("navigation", { name: "Routine steps" })).toBeVisible();
  await expect(rail.getByRole("link", { name: /Routines$/ })).toHaveAttribute(
    "aria-current",
    "page",
  );
});
