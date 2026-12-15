import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * Gates for the daily PIEM reading entry control (docs/PLAN-PIEM-METRIC.md §5).
 *
 * Runs in the DEMO world, which has the four seeded areas, so the control shows
 * one 1-10 input per area. Each test is one machine-checkable claim. The
 * control lives on its own page, /piem, since #92 (it used to sit above the
 * habits table on /goals/log); the tests stay scoped to the reading's own
 * fieldset all the same.
 */

const ROUTE = "/piem";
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

test("P6 the reading page and the habits log carry no gamification language", async ({
  page,
}) => {
  // /goals/log too: the reading used to live there and this was its only
  // banned-word scan, so moving the reading (#92) must not drop the log
  for (const route of [ROUTE, "/goals/log"]) {
    await page.goto(route);
    const body = (await page.locator("main").innerText()).toLowerCase();
    for (const word of [
      "streak",
      "score",
      "well done",
      "keep it up",
      "points",
      "reward",
    ]) {
      expect(body, `${route} says "${word}"`).not.toContain(word);
    }
  }
});

test("P7 saving the same values again within minutes is not a second reading (#84)", async ({
  page,
}, testInfo) => {
  await page.goto(ROUTE);
  const reading = page.getByRole("region", { name: "Daily reading" });
  const save = reading.getByRole("button", { name: "Save", exact: true });
  const box = (name: string) =>
    reading.getByRole("spinbutton", { name: new RegExp(`${name}, 1 to 10`, "i") });
  // A value no other test saves, shifted per retry, so a retried run never
  // starts out matching its own earlier save.
  const first = String(2 + testInfo.retry);
  const values: Record<string, string> = {
    Physical: first,
    Intellectual: "5",
    Emotional: "5",
    Meaning: "5",
  };
  const fillAll = async () => {
    for (const [name, v] of Object.entries(values)) await box(name).fill(v);
  };

  // Saved-round chips are the toggle buttons. In the demo world "today" is the
  // fixture date, so a chip saved now reads "+Nd" rather than a clock time.
  const chips = reading.locator("button[aria-pressed]");
  const before = await chips.count();

  await fillAll();
  await save.click();
  await expect(box("Physical")).toHaveValue("");
  await expect(chips).toHaveCount(before + 1);

  // The same four values again: Save stays disabled and says why.
  await fillAll();
  await expect(save).toBeDisabled();
  await expect(reading.getByText(/^Same as your .+ reading, nothing to save\.$/)).toBeVisible();

  // Change one value: it is a new reading, and Save adds a second chip.
  await box("Emotional").fill("6");
  await expect(save).toBeEnabled();
  await expect(reading.getByText(/nothing to save/)).toHaveCount(0);
  await save.click();
  await expect(box("Physical")).toHaveValue("");
  await expect(chips).toHaveCount(before + 2);
  // The chip's tooltip carries seconds, so same-minute rounds can be told apart.
  await expect(chips.last()).toHaveAttribute("title", /saved \d{1,2}:\d{2}:\d{2}/i);
});
