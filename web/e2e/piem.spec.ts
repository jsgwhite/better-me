import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * Gates for the daily PIEM reading entry control (docs/PLAN-PIEM-METRIC.md §5).
 *
 * Runs in the DEMO world, which has the four seeded areas, so the control shows
 * one 1-10 input per area. Each test is one machine-checkable claim. Scoped to
 * the reading's own fieldset so QuickLog's controls below it never interfere.
 */

const ROUTE = "/goals/log";
/** The reading's fieldset, by its legend. */
const group = { name: /quick read/i };

test("P1 the log shows a quick-read fieldset with one 1-10 input per area", async ({
  page,
}) => {
  const res = await page.goto(ROUTE);
  expect(res?.status()).toBe(200);
  const fieldset = page.getByRole("group", group);
  await expect(fieldset).toBeVisible();
  const inputs = fieldset.getByRole("spinbutton");
  await expect(inputs).toHaveCount(4);
  // each is bounded to 1..10, not an open number field
  for (let i = 0; i < 4; i++) {
    await expect(inputs.nth(i)).toHaveAttribute("min", "1");
    await expect(inputs.nth(i)).toHaveAttribute("max", "10");
  }
});

test("P2 a value persists across a reload after an explicit Save", async ({ page }) => {
  await page.goto(ROUTE);
  // Scoped to the reading control: the habits table below it has its own,
  // identically-labelled Save button.
  const reading = page.getByRole("region", { name: "Daily reading" });
  const physical = page.getByRole("spinbutton", { name: /Physical, 1 to 10/i });
  await physical.fill("8");
  // No autosave: typing alone must NOT persist — Save is a deliberate act.
  await reading.getByRole("button", { name: "Save", exact: true }).click();
  // Save clears the boxes (it also starts a fresh round) — the reload below
  // is what actually proves the value landed, not anything shown right now.
  await expect(physical).toHaveValue("");

  await page.reload();
  await expect(
    page.getByRole("spinbutton", { name: /Physical, 1 to 10/i }),
  ).toHaveValue("8");

  // A reading can be saved again the same day — the second Save is also kept.
  await page.getByRole("spinbutton", { name: /Physical, 1 to 10/i }).fill("6");
  await page.getByRole("region", { name: "Daily reading" })
    .getByRole("button", { name: "Save", exact: true })
    .click();
  await page.reload();
  await expect(
    page.getByRole("spinbutton", { name: /Physical, 1 to 10/i }),
  ).toHaveValue("6");
});

/**
 * Days are reached with the day scroller, counting back from the demo's
 * today (2026-09-01). The demo seed leaves every seventh day unrecorded
 * (seedPiem), so 2026-08-25, 08-18 and 08-11 have no saved round, and each
 * test below owns its own day so they never depend on run order.
 */
async function openDay(page: import("@playwright/test").Page, daysBack: number, iso: string) {
  await page.goto(ROUTE);
  const earlier = page.getByRole("button", { name: "Quick read, earlier day" });
  for (let i = 0; i < daysBack; i++) await earlier.click();
  const fieldset = page.getByRole("group", { name: `Quick read for ${iso}` });
  await expect(fieldset).toBeVisible();
  return fieldset;
}

const AREAS = ["Physical", "Intellectual", "Emotional", "Meaning"];
const boxIn = (fieldset: import("@playwright/test").Locator, name: string) =>
  fieldset.getByRole("spinbutton", { name: new RegExp(`${name}, 1 to 10`, "i") });
const saveReading = (page: import("@playwright/test").Page) =>
  page
    .getByRole("region", { name: "Daily reading" })
    .getByRole("button", { name: "Save", exact: true })
    .click();

test("P3 a day with a saved round shows its saved values, never the suggested 5", async ({
  page,
}) => {
  // 2026-08-27 is seeded without an Intellectual reading (seedPiem skips it
  // every fifth day), so that area must stay blank: no default fills a gap
  // in a day that was already recorded.
  const fieldset = await openDay(page, 5, "2026-08-27");
  const intellectual = boxIn(fieldset, "Intellectual");
  await expect(intellectual).toHaveValue("");
  await expect(intellectual).toHaveAttribute("placeholder", "–");
  await expect(intellectual).not.toHaveAttribute("data-suggested", "true");
  await expect(boxIn(fieldset, "Physical")).not.toHaveValue("");
  await expect(boxIn(fieldset, "Physical")).not.toHaveAttribute("data-suggested", "true");
});

test("P4 the suggested 5 records nothing until Save is pressed", async ({ page }) => {
  let fieldset = await openDay(page, 14, "2026-08-18");
  for (const a of AREAS) {
    await expect(boxIn(fieldset, a)).toHaveValue("5");
    await expect(boxIn(fieldset, a)).toHaveAttribute("data-suggested", "true");
    // visibly a suggestion: muted, not styled like a value the person gave
    await expect(boxIn(fieldset, a)).toHaveCSS("font-style", "italic");
    // and a screen reader gets the same cue
    await expect(boxIn(fieldset, a)).toHaveAccessibleDescription(/suggested value/i);
  }
  await expect(fieldset.getByText(/shows 5, the normal reading, as a suggestion/)).toBeVisible();
  // No "Skip" button exists: not saving is already the honest no-op.
  await expect(
    page.getByRole("button", { name: /Skip today.?s read/i }),
  ).toHaveCount(0);

  // Leave without saving: the day is still unrecorded, so it still only
  // suggests 5 rather than showing a saved reading.
  fieldset = await openDay(page, 14, "2026-08-18");
  for (const a of AREAS) {
    await expect(boxIn(fieldset, a)).toHaveAttribute("data-suggested", "true");
  }
});

test("P5 no critical or serious accessibility violations", async ({ page }) => {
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

test("P6 the reading control carries no gamification language", async ({
  page,
}) => {
  await page.goto(ROUTE);
  const body = (await page.locator("main").innerText()).toLowerCase();
  for (const word of [
    "streak",
    "score",
    "well done",
    "keep it up",
    "points",
    "reward",
  ]) {
    expect(body, `log page says "${word}"`).not.toContain(word);
  }
});

test("P7 on a day with no reading, Save alone writes four 5s", async ({ page }) => {
  let fieldset = await openDay(page, 21, "2026-08-11");
  await saveReading(page);
  // Save starts a fresh round: the boxes empty, no 5s re-suggested, and the
  // hint no longer claims the boxes show 5.
  await expect(boxIn(fieldset, "Physical")).toHaveValue("");
  await expect(fieldset.getByText(/as a suggestion/)).toHaveCount(0);

  // Scroll away and back in the same visit: the day now has a reading, so
  // it must not go back to suggesting 5s that a second Save would write.
  await page.getByRole("button", { name: "Quick read, later day" }).click();
  await page.getByRole("button", { name: "Quick read, earlier day" }).click();
  await expect(page.getByRole("group", { name: "Quick read for 2026-08-11" })).toBeVisible();
  for (const a of AREAS) {
    await expect(boxIn(fieldset, a)).not.toHaveAttribute("data-suggested", "true");
  }

  fieldset = await openDay(page, 21, "2026-08-11");
  for (const a of AREAS) {
    await expect(boxIn(fieldset, a)).toHaveValue("5");
    // now a saved reading, not a suggestion
    await expect(boxIn(fieldset, a)).not.toHaveAttribute("data-suggested", "true");
  }
});

test("P8 an emptied box is not written; typing and arrows work from the shown 5", async ({
  page,
}) => {
  let fieldset = await openDay(page, 7, "2026-08-25");
  // Real keystrokes, not fill(): clicking a box showing 5 and typing 8 must
  // give 8, not "58".
  await boxIn(fieldset, "Physical").click();
  await page.keyboard.type("8");
  await expect(boxIn(fieldset, "Physical")).toHaveValue("8");
  await expect(boxIn(fieldset, "Physical")).toHaveCSS("font-style", "normal");
  await page.getByRole("button", { name: "Intellectual down" }).click();
  await expect(boxIn(fieldset, "Intellectual")).toHaveValue("4");
  await boxIn(fieldset, "Meaning").fill("");
  await expect(boxIn(fieldset, "Meaning")).toHaveValue("");
  await saveReading(page);

  fieldset = await openDay(page, 7, "2026-08-25");
  await expect(boxIn(fieldset, "Physical")).toHaveValue("8");
  await expect(boxIn(fieldset, "Intellectual")).toHaveValue("4");
  await expect(boxIn(fieldset, "Emotional")).toHaveValue("5");
  await expect(boxIn(fieldset, "Meaning")).toHaveValue("");
});
