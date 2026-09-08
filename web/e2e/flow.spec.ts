import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * Gates for the full flow (docs/UI-HOME.md §3).
 *
 * Driven with `?fast=1`, which compresses the embedded meditation clock. The
 * claims: the three steps compose the screens the app already has, every step
 * is skippable in any direction, and the recap describes without scoring.
 */

const ROUTE = "/flow?fast=1";

test("FL1 renders at step 1 with a three-step header", async ({ page }) => {
  const res = await page.goto(ROUTE);
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "The full flow",
  );
  for (const name of ["Track", "Sit", "Talk"]) {
    await expect(
      page.getByRole("button", { name: new RegExp(`step \\d: ${name}`, "i") }),
    ).toBeVisible();
  }
  // step 1 reuses the day logger
  await expect(page.getByText("Log for a day")).toBeVisible();
});

test("FL2 Next advances to the meditation step", async ({ page }) => {
  await page.goto(ROUTE);
  await page.getByRole("button", { name: /Next: sit/i }).click();
  await expect(page.getByRole("button", { name: "Begin" })).toBeVisible();
  await expect(page.getByText("Log for a day")).toBeHidden();
});

test("FL3 the meditation step can be skipped straight to the talk", async ({
  page,
}) => {
  await page.goto(ROUTE);
  await page.getByRole("button", { name: /Next: sit/i }).click();
  // Step 2 is code-split (next/dynamic, ssr:false), so its controls appear
  // only once that chunk lands. Wait for it explicitly rather than leaning on
  // click()'s auto-wait, which flaked under a full-suite run.
  const skip = page.getByRole("button", { name: /Skip the meditation/i });
  await expect(skip).toBeVisible({ timeout: 15000 });
  await skip.click();
  // step 3 reuses the live-session opening
  await expect(
    page.getByRole("button", { name: "Just start talking" }),
  ).toBeVisible();
});

test("FL4 the step header jumps in any direction", async ({ page }) => {
  await page.goto(ROUTE);
  await page.getByRole("button", { name: /step 3: Talk/i }).click();
  await expect(
    page.getByRole("button", { name: "Just start talking" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /step 1: Track/i }).click();
  await expect(page.getByText("Log for a day")).toBeVisible();
});

test("FL5 skipping every step reaches a recap that scores nothing", async ({
  page,
}) => {
  await page.goto(ROUTE);
  await page.getByRole("button", { name: /Skip to the talk/i }).click();
  await page.getByRole("button", { name: /Skip the talk/i }).click();

  await expect(page.getByText("That is the three steps.")).toBeVisible();
  const recap = (await page.locator("main").innerText()).toLowerCase();
  expect(recap).toContain("skipped");
  for (const word of ["well done", "great", "streak", "come back", "nice work"]) {
    expect(recap, `recap says "${word}"`).not.toContain(word);
  }
  await expect(page.getByRole("link", { name: "Back to home" })).toHaveAttribute(
    "href",
    "/",
  );
});

test("FL6 the talk-step goal field accepts spaces while typing", async ({
  page,
}) => {
  await page.goto(ROUTE);
  await page.getByRole("button", { name: /Skip to the talk/i }).click();

  const goal = page.locator("#session-goal");
  await expect(goal).toBeVisible();
  // pressSequentially fires real keydown/input per character — `fill` would
  // set the value wholesale and miss a trim-on-keystroke bug.
  await goal.pressSequentially("leave work on time");
  await expect(goal).toHaveValue("leave work on time");
});

test("FL7 nothing from the flow is written to browser storage", async ({
  page,
}) => {
  await page.goto(ROUTE);
  await page.getByRole("button", { name: /Next: sit/i }).click();
  await page.getByRole("button", { name: /Skip the meditation/i }).click();
  await page.getByRole("button", { name: /Skip the talk/i }).click();

  const dump = await page.evaluate(() => {
    const grab = (s: Storage) =>
      Object.keys(s).map((k) => `${k}=${s.getItem(k) ?? ""}`);
    return [...grab(localStorage), ...grab(sessionStorage)].join("\n").toLowerCase();
  });
  for (const leak of ["thought", "evidence", "distortion", "mood", "anxious"]) {
    expect(dump.includes(leak), `"${leak}" in storage:\n${dump}`).toBe(false);
  }
});

test("FL9 step 1 opens with the daily reading — four 1-10 inputs", async ({
  page,
}) => {
  await page.goto(ROUTE);
  const fieldset = page.getByRole("group", { name: /quick read/i });
  await expect(fieldset).toBeVisible();
  await expect(fieldset.getByRole("spinbutton")).toHaveCount(4);
  // it sits with the day logger, which is the rest of step 1
  await expect(page.getByText("Log for a day")).toBeVisible();
});

test("FL8 no critical or serious accessibility violations", async ({ page }) => {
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
