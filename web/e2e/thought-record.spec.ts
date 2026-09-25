import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const FORM = "/sessions/new/thought-record";

/**
 * Gates for the thought-record capture form.
 *
 * The interesting assertions here are not "does the form work" but "does the
 * form refuse to invent data" — the null-vs-zero rule, applied at the point of
 * capture rather than display.
 */

test("T1 form renders on the canonical CBT step order", async ({ page }) => {
  const res = await page.goto(FORM);
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Thought record");
  // Situation before thought before feelings — the worksheet order is not
  // arbitrary; rating the emotion after arguing with it contaminates it.
  await expect(page.getByText("Step 1 of 6")).toBeVisible();
  await expect(page.getByText("What was happening?")).toBeVisible();
});

test("T2 can walk the whole form and save — and the record is really stored", async ({
  page,
}) => {
  // "Saved" used to appear with no write behind it: the button just set a flag
  // and the screen said "Your thought record is stored". This asserts the claim
  // the screen makes, by finding the record afterwards.
  const situation = `Awake at 2am after checking email ${Date.now()}`;
  await page.goto(FORM);
  await page.getByRole("textbox", { name: "Situation" }).fill(situation);
  await page.getByRole("button", { name: "Next", exact: true }).click();

  await page.getByRole("textbox", { name: "Automatic thought" }).fill("I'll be useless tomorrow");
  await page.getByRole("button", { name: "Next", exact: true }).click();

  await page.getByRole("textbox", { name: "Add a feeling" }).fill("anxious");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("slider", { name: /anxious intensity before/i })).toBeVisible();
  await page.getByRole("button", { name: "Next", exact: true }).click();

  await page.getByRole("textbox", { name: "Add to Evidence for" }).fill("I did sleep badly");
  await page.getByRole("button", { name: "Add", exact: true }).first().click();
  await page.getByRole("button", { name: "Next", exact: true }).click();

  await page.getByRole("textbox", { name: "Balanced thought" }).fill("I've worked tired before");
  await page.getByRole("button", { name: "Next", exact: true }).click();

  await page.getByRole("button", { name: "Save record" }).click();
  await expect(page.getByRole("heading", { name: "Saved" })).toBeVisible();

  // it survives leaving the page
  await page.goto("/artefacts?view=list");
  await expect(page.getByText(situation)).toBeVisible();
});

/**
 * The gate that matters. An untouched "after" slider must display a dash, not
 * its own resting position — otherwise the app records an intensity the person
 * never reported. Same rule that made the metric logger use chips instead of a
 * slider; here the slider is justified (a 0-100 scale genuinely is continuous)
 * so the empty state has to be handled explicitly instead.
 */
test("T3 an untouched re-rating is unrated in the UI and to assistive tech", async ({ page }) => {
  await page.goto(FORM);
  await page.getByRole("textbox", { name: "Situation" }).fill("x");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("textbox", { name: "Automatic thought" }).fill("y");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("textbox", { name: "Add a feeling" }).fill("anxious");
  await page.getByRole("button", { name: "Add", exact: true }).click();

  // jump to the re-rate step without touching the "after" slider
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText("How strong is the feeling now?")).toBeVisible();

  // 1. visibly a dash
  await expect(page.getByText("—", { exact: true }).first()).toBeVisible();

  /*
   * 2. and unrated in the accessibility tree too.
   *
   * The first version of this test only checked visible text and PASSED while
   * a screen reader was being told "50" — the range input's value attribute
   * has to park somewhere. Asserting aria-valuetext is what actually encodes
   * the claim "we never report a rating the user did not give".
   */
  const slider = page.getByRole("slider", { name: /anxious intensity after/i });
  await expect(slider).toHaveAttribute("aria-valuetext", "not rated");
  await expect(slider).toHaveAttribute("data-rated", "false");
});

test("T4 a re-rating can be cleared back to unrated", async ({ page }) => {
  await page.goto(FORM);
  await page.getByRole("textbox", { name: "Situation" }).fill("x");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("textbox", { name: "Automatic thought" }).fill("y");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("textbox", { name: "Add a feeling" }).fill("anxious");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Next", exact: true }).click();

  await page.getByRole("slider", { name: /anxious intensity after/i }).fill("30");
  await expect(page.getByText("30", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /clear anxious re-rating/i }).click();
  await expect(page.getByText("—", { exact: true }).first()).toBeVisible();
});

test("T5 nothing in the form is mandatory", async ({ page }) => {
  await page.goto(FORM);
  await expect(page.getByText("Nothing here is required")).toBeVisible();
  // straight to the end without entering anything
  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: "Save record" }).click();
  await expect(page.getByRole("heading", { name: "Saved" })).toBeVisible();
});

test("T6 distortion labels name a thought, not a person", async ({ page }) => {
  await page.goto(FORM);
  for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText(/Notice any of these patterns/)).toBeVisible();

  const main = (await page.locator("main").innerText()).toLowerCase();
  for (const w of ["disorder", "symptom", "diagnos", "patient", "you are"]) {
    expect(main, `found "${w}" in distortion UI`).not.toContain(w);
  }
});

test("T7 form has no critical or serious a11y violations", async ({ page }) => {
  await page.goto(FORM);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const bad = results.violations.filter(
    (v) => v.impact === "critical" || v.impact === "serious",
  );
  if (bad.length) console.error(bad.map((v) => `${v.impact}: ${v.id} — ${v.help}`).join("\n"));
  expect(bad).toHaveLength(0);
});
