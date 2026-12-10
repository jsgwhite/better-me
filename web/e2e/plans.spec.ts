import { test, expect } from "@playwright/test";

/**
 * Goals. Demo world: habits exist. The claims: a short-term goal can link to
 * several habits and the links survive a reload; zero links is a valid state;
 * logging nothing is implied by a link; no percentages or progress anywhere.
 */

test("PL1 the rail offers Goals and the page says what it is", async ({ page }) => {
  await page.goto("/plans");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Goals");
  await expect(page.getByRole("navigation").getByRole("link", { name: /Goals$/ })).toBeVisible();
});

test("PL1b neither the rail nor the goals page mentions todos", async ({ page }) => {
  await page.goto("/plans");
  // open the add form too, so its labels are on the page
  await page.getByRole("button", { name: "Add a short-term goal" }).click();
  expect((await page.getByRole("navigation").innerText()).toLowerCase()).not.toMatch(/todo/);
  expect((await page.locator("main").innerText()).toLowerCase()).not.toMatch(/todo/);
});

test("PL2 a short-term goal linked to two habits keeps both links after a reload", async ({ page }) => {
  const title = `Ring the dentist ${Date.now()}`;
  await page.goto("/plans");
  await page.getByRole("button", { name: "Add a short-term goal" }).click();
  await page.getByLabel("Short-term goal", { exact: true }).fill(title);
  const boxes = page.getByRole("group", { name: /Habits/ }).getByRole("checkbox");
  expect(await boxes.count()).toBeGreaterThan(1);
  await boxes.nth(0).check();
  await boxes.nth(1).check();
  await page.getByRole("button", { name: "Save", exact: true }).click();

  const card = page.getByRole("listitem").filter({ hasText: title });
  await expect(card).toBeVisible();
  await expect(card).toContainText("Habits:");
  await page.reload();
  await expect(page.getByRole("listitem").filter({ hasText: title })).toContainText("Habits:");
  await expect(page.getByRole("listitem").filter({ hasText: title })).not.toContainText("No habits linked.");
});

test("PL3 a goal with no habits is valid and states it", async ({ page }) => {
  const statement = `Read more ${Date.now()}`;
  await page.goto("/plans");
  await page.getByRole("button", { name: "Add a goal" }).click();
  await page.getByLabel("Goal", { exact: true }).fill(statement);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const card = page.getByRole("listitem").filter({ hasText: statement });
  await expect(card).toContainText("No habits linked.");
});

test("PL4 marking a short-term goal done moves it to Done with its date, and it can be reopened", async ({ page }) => {
  const title = `Water plants ${Date.now()}`;
  await page.goto("/plans");
  await page.getByRole("button", { name: "Add a short-term goal" }).click();
  await page.getByLabel("Short-term goal", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const row = page.getByRole("listitem").filter({ hasText: title });
  await row.getByRole("checkbox").click();

  await page.getByText(/^Done \(\d+\)/).click();
  await expect(page.getByText(title).first()).toBeVisible();
  await expect(page.getByText(/— done \d/).first()).toBeVisible();
  await page.getByRole("checkbox", { name: `Reopen ${title}` }).click();
  await expect(page.getByRole("listitem").filter({ hasText: title })).toContainText("No due date");
});

test("PL5 an empty title is refused with a reason, nothing is written", async ({ page }) => {
  await page.goto("/plans");
  await page.getByRole("button", { name: "Add a goal" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("say what the goal is");
});

test("PL6 no percentages, progress bars or streak words on the page", async ({ page }) => {
  await page.goto("/plans");
  const main = await page.locator("main").innerText();
  expect(main).not.toMatch(/\d\s*%/);
  expect(main.toLowerCase()).not.toMatch(/streak|overdue|days left|progress/);
  await expect(page.getByRole("progressbar")).toHaveCount(0);
});
