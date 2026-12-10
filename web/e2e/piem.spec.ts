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

test("P3 an untouched area is blank — a placeholder, never a fabricated 0", async ({
  page,
}) => {
  await page.goto(ROUTE);
  // Emotional is left untouched; it must be empty, not zero.
  const emotional = page.getByRole("spinbutton", { name: /Emotional, 1 to 10/i });
  await expect(emotional).toHaveValue("");
  await expect(emotional).toHaveAttribute("placeholder", "–");
});

test("P4 leaving every area untouched records nothing — no separate skip step needed", async ({
  page,
}) => {
  await page.goto(ROUTE);
  // No "Skip" button exists: not entering a reading and not saving it is
  // already the honest no-op, so there is nothing extra to click.
  await expect(
    page.getByRole("button", { name: /Skip today.?s read/i }),
  ).toHaveCount(0);

  await page.reload();
  const intellectual = page.getByRole("spinbutton", {
    name: /Intellectual, 1 to 10/i,
  });
  await expect(intellectual).toHaveValue("");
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

/**
 * P7 — "Fill blanks with 5" (issue #83). Run on 2026-08-25, a day the demo
 * seed deliberately leaves unrecorded (seedPiem skips every seventh day) and
 * no other spec writes to, so "blank on load" is a real claim here.
 */
async function openUnrecordedDay(page: import("@playwright/test").Page) {
  await page.goto(ROUTE);
  const earlier = page.getByRole("button", { name: "Quick read, earlier day" });
  for (let i = 0; i < 7; i++) await earlier.click();
  const fieldset = page.getByRole("group", { name: "Quick read for 2026-08-25" });
  await expect(fieldset).toBeVisible();
  return fieldset;
}

test("P7 Fill blanks with 5 fills only blank boxes, and only Save writes them", async ({
  page,
}) => {
  let fieldset = await openUnrecordedDay(page);
  const box = (name: string) =>
    fieldset.getByRole("spinbutton", { name: new RegExp(`${name}, 1 to 10`, "i") });
  const fillBlanks = page.getByRole("button", { name: "Fill blanks with 5" });

  // Blank on load: no prefilled 5 anywhere.
  for (const a of ["Physical", "Intellectual", "Emotional", "Meaning"]) {
    await expect(box(a)).toHaveValue("");
  }

  // A typed value is never overwritten; every blank box gets 5.
  await box("Physical").fill("8");
  await fillBlanks.click();
  await expect(box("Physical")).toHaveValue("8");
  await expect(box("Intellectual")).toHaveValue("5");
  await expect(box("Emotional")).toHaveValue("5");
  await expect(box("Meaning")).toHaveValue("5");
  // Nothing left blank, so the control has nothing more to do.
  await expect(fillBlanks).toBeDisabled();

  // Nothing is written until Save: a reload without saving shows blanks.
  fieldset = await openUnrecordedDay(page);
  await expect(box("Intellectual")).toHaveValue("");

  // Fill again, then empty one box by hand: a box left blank is not written.
  await box("Physical").fill("8");
  await page.getByRole("button", { name: "Fill blanks with 5" }).click();
  await box("Meaning").fill("");
  await page
    .getByRole("region", { name: "Daily reading" })
    .getByRole("button", { name: "Save", exact: true })
    .click();
  // Save clears the boxes for a fresh round.
  await expect(box("Intellectual")).toHaveValue("");

  fieldset = await openUnrecordedDay(page);
  await expect(box("Physical")).toHaveValue("8");
  await expect(box("Intellectual")).toHaveValue("5");
  await expect(box("Emotional")).toHaveValue("5");
  await expect(box("Meaning")).toHaveValue("");
});
