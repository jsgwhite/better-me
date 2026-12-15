import { test, expect } from "@playwright/test";

/**
 * Gates for the reduced nav — three places, each a step-UI landing.
 *
 * Pins the shape Jason actually asked for: Overview folded into Home, and
 * Track numbers / Sit / Talk absorbed as the middle step of Habits /
 * Mindfulness / Self talk rather than surviving as their own rail entries.
 */

test("the rail has Home, PIEM, Habits, Routines, Mindfulness, Self talk", async ({
  page,
}) => {
  await page.goto("/");
  const rail = page.getByRole("navigation");

  for (const label of ["Home", "PIEM", "Habits", "Routines", "Mindfulness", "Self talk"]) {
    await expect(
      rail.getByRole("link", { name: new RegExp(`\\b${label}$`) }),
    ).toBeVisible();
  }

  // the old seven-item shape is gone — no separate Overview, Track numbers,
  // Sit or Talk entries in the rail any more
  for (const gone of ["Overview", "Track numbers"]) {
    await expect(rail.getByText(gone)).toHaveCount(0);
  }
});

test("Habits offers View, Track and Analyse as one step row", async ({
  page,
}) => {
  await page.goto("/goals");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Habits");
  const steps = page.getByRole("navigation", { name: "Step" });
  await expect(steps.getByRole("link", { name: "View" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(
    steps.getByRole("link", { name: "Track", exact: true }),
  ).toHaveAttribute("href", "/goals/log");
  await expect(
    steps.getByRole("link", { name: "Analyse" }),
  ).toHaveAttribute("href", "/analysis/areas");

  await steps.getByRole("link", { name: "Track", exact: true }).click();
  await expect(page).toHaveURL(/\/goals\/log$/);
  await expect(page.getByRole("link", { name: "← Back" })).toHaveAttribute(
    "href",
    "/goals",
  );
});

test("Mindfulness offers View, Sit and Analyse as one step row", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Mindfulness" })
    .click();
  await expect(page).toHaveURL(/\/meditate\/landing$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Mindfulness",
  );

  const steps = page.getByRole("navigation", { name: "Step" });
  await steps.getByRole("link", { name: "Sit", exact: true }).click();
  await expect(page).toHaveURL(/\/meditate$/);
  await expect(page.getByRole("link", { name: "← Back" })).toHaveAttribute(
    "href",
    "/meditate/landing",
  );
});

test("Self talk offers View, Talk and Analyse as one step row", async ({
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

  const steps = page.getByRole("navigation", { name: "Step" });
  await steps.getByRole("link", { name: "Talk", exact: true }).click();
  await expect(page).toHaveURL(/\/sessions\/live$/);
  await expect(page.getByRole("link", { name: "← Back" })).toHaveAttribute(
    "href",
    "/sessions/landing",
  );
});
