import { test, expect } from "@playwright/test";

/**
 * Gates for the nav consolidation (feat(nav): landings on View·Add·Analyse).
 *
 * The rail used to split the same seven places into two groups — "Home" for
 * looking, "Do the work" for acting — which put Meditation and Self talk on
 * two different routes depending on which head you clicked. These tests pin
 * the merged shape: one group, seven children, and the two new landings.
 */

test("the rail shows one group with all seven places, not two", async ({
  page,
}) => {
  await page.goto("/");
  const rail = page.getByRole("navigation");

  for (const label of [
    "Overview",
    "Habits",
    "Meditation",
    "Self talk",
    "Track numbers",
    "Sit",
    "Talk",
  ]) {
    // rail links carry a glyph prefix in their accessible name (e.g.
    // "◎ Meditation"), so match with a name/label boundary anchored to the
    // end — plain substring would also match "Self talk" for "Talk".
    await expect(
      rail.getByRole("link", { name: new RegExp(`\\b${label}$`) }),
    ).toBeVisible();
  }

  // the old second head is gone — its pieces still exist, just as siblings
  await expect(rail.getByText("Do the work")).toHaveCount(0);
});

test("Meditation in the rail opens the landing, not the analysis page directly", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Meditation" })
    .click();
  await expect(page).toHaveURL(/\/meditate\/landing$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Meditation",
  );
});

test("the Meditation landing offers View, Add and Analyse", async ({
  page,
}) => {
  await page.goto("/meditate/landing");
  await expect(
    page.getByRole("link", { name: "View", exact: true }),
  ).toHaveAttribute("href", "/meditate");
  await expect(
    page.getByRole("link", { name: "Add", exact: true }),
  ).toHaveAttribute("href", "/meditate");
  await expect(
    page.getByRole("link", { name: "Analyse", exact: true }),
  ).toHaveAttribute("href", "/meditate/analysis");
});

test("View on the Meditation landing goes to the sit itself", async ({
  page,
}) => {
  await page.goto("/meditate/landing");
  await page.getByRole("link", { name: "View", exact: true }).click();
  await expect(page).toHaveURL(/\/meditate$/);
});

test("Self talk in the rail opens the landing, and it offers all three moves", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Self talk" })
    .click();
  await expect(page).toHaveURL(/\/sessions\/landing$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Self talk",
  );
  await expect(
    page.getByRole("link", { name: "View", exact: true }),
  ).toHaveAttribute("href", "/sessions");
  await expect(
    page.getByRole("link", { name: "Add", exact: true }),
  ).toHaveAttribute("href", "/sessions/live");
  await expect(
    page.getByRole("link", { name: "Analyse", exact: true }),
  ).toHaveAttribute("href", "/sessions/analysis");
});
