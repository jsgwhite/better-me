import { test, expect, type Page } from "@playwright/test";

/** Pick an option button: the radio is visually hidden, so click its label as a person would. */
async function choose(page: Page, name: string) {
  const exact = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);
  await page.locator("main fieldset label").filter({ hasText: exact }).click();
  await expect(page.getByRole("radio", { name })).toBeChecked();
}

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
  await page.getByRole("button", { name: "Add a goal" }).click();
  await choose(page, "Short term");
  expect((await page.getByRole("navigation").innerText()).toLowerCase()).not.toMatch(/todo/);
  expect((await page.locator("main").innerText()).toLowerCase()).not.toMatch(/todo/);
});

test("PL2 a short-term goal linked to two habits keeps both links after a reload", async ({ page }) => {
  const title = `Ring the dentist ${Date.now()}`;
  await page.goto("/plans");
  await page.getByRole("button", { name: "Add a goal" }).click();
  await page.getByLabel("Goal", { exact: true }).fill(title);
  await choose(page, "Short term");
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
  await page.getByRole("button", { name: "Add a goal" }).click();
  await page.getByLabel("Goal", { exact: true }).fill(title);
  await choose(page, "Short term");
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

test("PL7 the date field appears only for By a date, and a short-term goal keeps its due date", async ({ page }) => {
  const title = `Book the boiler service ${Date.now()}`;
  await page.goto("/plans");
  await page.getByRole("button", { name: "Add a goal" }).click();
  // no bare date field until a date is asked for
  await expect(page.locator('main input[type="date"]')).toHaveCount(0);
  await page.getByLabel("Goal", { exact: true }).fill(title);
  await choose(page, "Short term");
  await choose(page, "By a date");
  const due = page.getByLabel("Due date");
  await expect(due).toBeVisible();

  // By a date with no date is refused, with a reason, and nothing is written
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("pick the date, or choose No date");
  await expect(page.getByRole("listitem").filter({ hasText: title })).toHaveCount(0);

  await due.fill("2099-03-04");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const card = page.getByRole("region", { name: "Short-term goals" }).getByRole("listitem").filter({ hasText: title });
  await expect(card).toContainText("Due 4 Mar");
});

test("PL8 a long-term goal by a date shows its target date under Ongoing goals", async ({ page }) => {
  const statement = `Run a 10k ${Date.now()}`;
  await page.goto("/plans");
  await page.getByRole("button", { name: "Add a goal" }).click();
  // long term is the default horizon
  await expect(page.getByRole("radio", { name: "Long term" })).toBeChecked();
  await page.getByLabel("Goal", { exact: true }).fill(statement);
  await choose(page, "By a date");
  await page.getByLabel("Target date").fill("2099-06-01");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const card = page.getByRole("region", { name: "Ongoing goals" }).getByRole("listitem").filter({ hasText: statement });
  await expect(card).toContainText("Target 1 Jun");
});

test("PL9 a date typed then dropped is not saved, and a refusal does not outlive its form", async ({ page }) => {
  const title = `Call the dentist ${Date.now()}`;
  await page.goto("/plans");
  await page.getByRole("button", { name: "Add a goal" }).click();
  await page.getByLabel("Goal", { exact: true }).fill(title);
  await choose(page, "Short term");
  await choose(page, "By a date");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const alert = page.locator("main").getByRole("alert");
  await expect(alert).toContainText("pick the date, or choose No date");
  // changing an option clears the refusal it was about
  await page.getByLabel("Due date").fill("2099-03-04");
  await choose(page, "No date");
  await expect(alert).toHaveCount(0);

  await page.getByRole("button", { name: "Save", exact: true }).click();
  const card = page.getByRole("region", { name: "Short-term goals" }).getByRole("listitem").filter({ hasText: title });
  await expect(card).toBeVisible();
  await expect(card).not.toContainText("Due");

  // a refusal goes when the form is cancelled
  await page.getByRole("button", { name: "Add a goal" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(alert).toContainText("say what the goal is");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(alert).toHaveCount(0);
});

test("PL10 each ongoing goal shows its activity and dates, and the filters narrow the list (#74)", async ({ page }) => {
  // Demo world: g_garden's target date passed a week ago (going quiet);
  // g_father has no habit and was added months ago (resting).
  await page.goto("/plans");
  const ongoing = page.getByRole("region", { name: "Ongoing goals" });
  const card = (name: string) => ongoing.getByRole("listitem").filter({ hasText: name });

  await expect(card("Less doomscrolling")).toContainText(/Active · Last logged yesterday\./);
  await expect(card("Clear the garden beds before spring")).toContainText("Going quiet · Target date passed 7 days ago.");
  await expect(card("Make peace with my father")).toContainText(/Resting · Added \d+ days ago\./);
  await expect(card("Make peace with my father")).toContainText("No habit linked");
  await expect(card("Less doomscrolling")).not.toContainText("No habit linked");
  await expect(card("Less doomscrolling")).toContainText(/Added \d+ Jul/);

  const filters = ongoing.getByRole("group", { name: "Show goals" });
  await filters.getByRole("button", { name: /^Going quiet/ }).click();
  await expect(filters.getByRole("button", { name: /^Going quiet/ })).toHaveAttribute("aria-pressed", "true");
  await expect(ongoing.getByRole("listitem")).toHaveCount(1);
  await expect(card("Clear the garden beds before spring")).toBeVisible();

  await filters.getByRole("button", { name: /^Resting/ }).click();
  await expect(card("Make peace with my father")).toBeVisible();
  await expect(card("Less doomscrolling")).toHaveCount(0);

  await filters.getByRole("button", { name: /^No habit/ }).click();
  await expect(card("Make peace with my father")).toBeVisible();
  await expect(card("Clear the garden beds before spring")).toBeVisible();
  await expect(card("Sleep between 7 and 9 hours")).toHaveCount(0);

  await filters.getByRole("button", { name: /^All/ }).click();
  await expect(card("Sleep between 7 and 9 hours")).toBeVisible();
});

test("PL11 a new goal is dated today, and linking a habit drops the no-habit warning (#74)", async ({ page }) => {
  const statement = `Paint the fence ${Date.now()}`;
  await page.goto("/plans");
  await page.getByRole("button", { name: "Add a goal" }).click();
  await page.getByLabel("Goal", { exact: true }).fill(statement);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const card = page.getByRole("region", { name: "Ongoing goals" }).getByRole("listitem").filter({ hasText: statement });
  await expect(card).toContainText("No habit linked");
  await expect(card).toContainText("Active");
  await expect(card).not.toContainText("before dates were kept");

  await card.getByRole("button", { name: "Change habits" }).click();
  await card.getByRole("checkbox", { name: "Gym" }).check();
  await card.getByRole("button", { name: "Save links" }).click();
  await expect(card).toContainText("Habits: Gym");
  await expect(card).not.toContainText("No habit linked");
});
