import { test, expect } from "@playwright/test";

/**
 * Gates for the daily reading's own page, /piem (#92): the entry form, a
 * radar of the reading and a remembered toggle to the area cards.
 *
 * DEMO world. PG3 writes a reading for today; it only writes Meaning, which
 * no other spec reads for today (piem.spec.ts uses Physical, Emotional and
 * Intellectual).
 */

const ROUTE = "/piem";

test("PG1 the rail and the old places lead to the PIEM page", async ({ page }) => {
  await page.goto("/");
  const rail = page.getByRole("navigation");
  await rail.getByRole("link", { name: /\bPIEM$/ }).click();
  await expect(page).toHaveURL(/\/piem$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("PIEM");
  await expect(page.getByRole("group", { name: /quick read/i })).toBeVisible();

  // /goals/log no longer carries the reading; it points here
  await page.goto("/goals/log");
  await expect(page.getByRole("group", { name: /quick read/i })).toHaveCount(0);
  await page.getByRole("link", { name: "log today's reading" }).click();
  await expect(page).toHaveURL(/\/piem$/);
});

test("PG2 the radar shows by default, with a table of the same numbers", async ({
  page,
}) => {
  await page.goto(ROUTE);
  await page.evaluate(() => localStorage.removeItem("betterme.settings.piemView"));
  await page.reload();
  await expect(page.getByRole("button", { name: "Radar" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByTestId("piem-radar")).toBeVisible();
  // the radar is always today's, whatever day the form is on, and says so
  await expect(page.getByTestId("piem-radar-day")).toContainText("always shows today's reading");
  const table = page.getByRole("table", { name: /same reading as a table/i });
  await expect(table).toBeVisible();
  // one row per area, each named
  for (const area of ["Physical", "Intellectual", "Emotional", "Meaning"]) {
    await expect(table.getByRole("rowheader", { name: area })).toBeVisible();
  }
  // the previous reading is offered as a second column when there is one.
  // The dashed outline below depends on the demo seed: its previous day has
  // two neighbouring areas filled. A seed change there breaks this line.
  await expect(page.getByTestId("piem-radar-previous")).toHaveCount(1);
});

test("PG3 a reading saved on the page shows up in the radar's table", async ({
  page,
}) => {
  await page.goto(ROUTE);
  const reading = page.getByRole("region", { name: "Daily reading" });
  await page.getByRole("spinbutton", { name: "Meaning, 1 to 10" }).fill("3");
  await reading.getByRole("button", { name: "Save", exact: true }).click();

  const table = page.getByRole("table", { name: /same reading as a table/i });
  const meaningRow = table.getByRole("row").filter({
    has: page.getByRole("rowheader", { name: "Meaning" }),
  });
  // the server action revalidates /piem, so the radar follows without a reload
  await expect(meaningRow.getByRole("cell").first()).toHaveText("3");
  await page.reload();
  await expect(meaningRow.getByRole("cell").first()).toHaveText("3");
});

test("PG4 the view toggle switches to the area cards and is remembered", async ({
  page,
}) => {
  await page.goto(ROUTE);
  await page.getByRole("button", { name: "Area cards" }).click();
  await expect(page.getByRole("button", { name: "Area cards" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByTestId("piem-radar")).toHaveCount(0);
  await expect(page.getByText(/read the habits linked to each area/)).toBeVisible();

  await page.reload();
  await expect(page.getByRole("button", { name: "Area cards" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByTestId("piem-radar")).toHaveCount(0);

  await page.getByRole("button", { name: "Radar" }).click();
  await expect(page.getByTestId("piem-radar")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("piem-radar")).toBeVisible();
});

test("PG5 the radar shape grows in once when motion is allowed", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(ROUTE);
  const shape = page.getByTestId("piem-radar-shape");
  expect(await shape.evaluate((el) => getComputedStyle(el).animationName)).toBe("radar-in");
});

test("PG6 with prefers-reduced-motion the radar shape is not animated", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(ROUTE);
  const shape = page.getByTestId("piem-radar-shape");
  expect(await shape.evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
});
