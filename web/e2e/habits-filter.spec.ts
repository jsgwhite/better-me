import { test, expect } from "@playwright/test";

/**
 * #94: the habits log reads top-down. A "Show habits for" filter sits at the
 * top, rows in the middle, and the table-wide actions (answered count, Save,
 * Copy, Paste) in a footer under the rows. Each row names the goal or routine
 * it belongs to.
 *
 * Demo world: "Sleep between 7 and 9 hours" -> Sleep, "Move most days" -> Gym,
 * "Less doomscrolling in the evening" -> Screen time. The demo routines only
 * have a "log the day" step, so no routine is offered.
 */

test.describe.configure({ mode: "serial" });

test("HF1 actions sit in a footer under the rows, the filter above them", async ({ page }) => {
  await page.goto("/goals/log");
  const habits = page.getByRole("region", { name: "Habits log" });
  const footer = habits.getByTestId("day-log-footer");
  await expect(footer.getByRole("button", { name: "Save", exact: true })).toBeVisible();
  await expect(footer.getByRole("button", { name: "Copy", exact: true })).toBeVisible();
  await expect(footer.getByText(/\d+ of \d+ answered/)).toBeVisible();

  const filterBox = await habits.getByLabel("Show habits for").boundingBox();
  const lastRow = await habits.getByRole("listitem").last().boundingBox();
  const footerBox = await footer.boundingBox();
  expect(filterBox!.y).toBeLessThan(lastRow!.y);
  expect(footerBox!.y).toBeGreaterThan(lastRow!.y);
});

test("HF2 the filter lists only goals with habits; choosing one leaves only its habits", async ({ page }) => {
  await page.goto("/goals/log");
  const habits = page.getByRole("region", { name: "Habits log" });
  const select = habits.getByLabel("Show habits for");

  // "Make peace with my father" has no habit, so it is not offered.
  await expect(select.locator("option", { hasText: "Make peace with my father" })).toHaveCount(0);
  // By value, not label: other specs share this database and may rename it.
  await expect(select.locator('option[value="goal:g_move"]')).toHaveCount(1);

  const rowsBefore = await habits.getByRole("listitem").count();
  expect(rowsBefore).toBeGreaterThan(1);

  await select.selectOption("goal:g_move");
  await expect(habits.getByRole("listitem")).toHaveCount(1);
  await expect(habits.getByRole("listitem").first()).toContainText("Gym");
  await expect(habits.getByText(/\d+ of 1 answered/)).toBeVisible();

  await select.selectOption("all");
  await expect(habits.getByRole("listitem")).toHaveCount(rowsBefore);
});

test("HF3 each row names its goal; a habit with none shows nothing", async ({ page }) => {
  await page.goto("/goals/log");
  const habits = page.getByRole("region", { name: "Habits log" });
  const sleep = habits.getByRole("listitem").filter({ hasText: "Sleep" }).first();
  await expect(sleep.getByTestId("habit-link-tags")).toContainText("Sleep between 7 and 9 hours");
  await expect(sleep.getByTitle("Goal: Sleep between 7 and 9 hours")).toBeVisible();

  const coffee = habits.getByRole("listitem").filter({ hasText: "Coffee" }).first();
  await expect(coffee.getByTestId("habit-link-tags")).toHaveCount(0);
});

test("HF4 Save with a filter on leaves hidden rows' values alone", async ({ page }) => {
  await page.goto("/goals/log");
  const habits = page.getByRole("region", { name: "Habits log" });
  // A past day nothing else in the suite writes to.
  for (let i = 0; i < 9; i++) {
    await habits.getByRole("button", { name: "Previous day" }).click();
  }
  const sleep = habits.getByRole("spinbutton", { name: "Sleep value" });
  const gym = habits.getByRole("spinbutton", { name: "Gym value" });
  await sleep.fill("8");
  await gym.fill("30");
  await expect(gym).toHaveValue("30");

  await habits.getByLabel("Show habits for").selectOption("goal:g_move");
  await expect(sleep).toHaveCount(0);
  await habits.getByTestId("day-log-footer").getByRole("button", { name: "Save", exact: true }).click();
  // Save promotes the shown row into a round and clears its box...
  await expect(gym).toHaveValue("");

  // ...but the hidden Sleep row keeps what was typed.
  await habits.getByLabel("Show habits for").selectOption("all");
  await expect(sleep).toHaveValue("8");
});

test("HF5 a saved round is only opened or deleted with every habit showing", async ({ page }) => {
  await page.goto("/goals/log");
  const habits = page.getByRole("region", { name: "Habits log" });
  // Another past day nothing else in the suite writes to.
  for (let i = 0; i < 11; i++) {
    await habits.getByRole("button", { name: "Previous day" }).click();
  }
  const sleep = habits.getByRole("spinbutton", { name: "Sleep value" });
  const gym = habits.getByRole("spinbutton", { name: "Gym value" });
  await sleep.fill("8");
  await gym.fill("30");
  await expect(gym).toHaveValue("30");
  const footer = habits.getByTestId("day-log-footer");
  await footer.getByRole("button", { name: "Save", exact: true }).click();
  await expect(sleep).toHaveValue("");

  // With a filter on, opening the round resets it to every habit, so Delete
  // can never remove a value the person cannot see.
  const select = habits.getByLabel("Show habits for");
  await select.selectOption("goal:g_move");
  await expect(sleep).toHaveCount(0);
  const round = habits.locator("button[aria-pressed]").filter({ hasNotText: /^(Yes|No|\d+)$/ }).first();
  await round.click();
  await expect(round).toHaveAttribute("aria-pressed", "true");
  await expect(select).toHaveValue("all");
  await expect(sleep).toHaveValue("8");
  await expect(gym).toHaveValue("30");

  // Choosing a filter closes the round again.
  await select.selectOption("goal:g_move");
  await expect(round).toHaveAttribute("aria-pressed", "false");
  await expect(habits.getByRole("button", { name: "Delete", exact: true })).toHaveCount(0);
});
