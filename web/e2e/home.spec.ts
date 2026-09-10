import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * Gates for the home overview (docs/UI-HOME.md §2).
 *
 * Home is a report, not a coach. Each test is one machine-checkable claim about
 * that: every number carries its denominator or a date, the topic caption
 * states its n, and nothing on the page reads as a score.
 */

test("HP1 renders with its own heading and the honesty line", async ({
  page,
}) => {
  const res = await page.goto("/");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Home");
  await expect(page.getByText(/Nothing here is a target/i)).toBeVisible();
});

test("HP2 the days tile carries its denominator", async ({ page }) => {
  await page.goto("/");
  // "29" alone is meaningless; "of the last 30 days" is the fact.
  await expect(page.getByText(/of the last 30 days/i).first()).toBeVisible();
});

test("HP3 the topic block states its sample size before the list", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByText(/n = \d+ of \d+ sessions analysed/)).toBeVisible();
});

test("HP4 recurring topics name sessions as ordinals, never as a fraction", async ({
  page,
}) => {
  await page.goto("/");
  const section = page
    .locator("section")
    .filter({ hasText: "What keeps coming up" });
  await expect(section.getByText(/sessions? \d+(, \d+)*/).first()).toBeVisible();
  // a fraction of sessions would be a score
  await expect(section.getByText(/\b\d+\s*\/\s*\d+\b/)).toHaveCount(0);
});

test("HP5 the routines card links into /goals/routines", async ({ page }) => {
  // Home now leads with routines, not the fixed full flow (that CTA lives on
  // /do, covered by HP6). The demo world seeds two routines, so the card offers
  // a Run link for the next one and an Edit/add link — both under /goals/routines.
  await page.goto("/");
  const card = page.locator("section", {
    has: page.getByRole("heading", { name: "Routines" }),
  });
  await expect(
    card.getByRole("link", { name: /^Run / }),
  ).toHaveAttribute("href", /\/goals\/routines\/[\w-]+\/run$/);
  await expect(
    card.getByRole("link", { name: "Edit / add" }),
  ).toHaveAttribute("href", "/goals/routines");

  // "Worth an eye" is folded away by default (a collapsed <details>)
  await expect(
    page.locator("details:not([open])").filter({ hasText: "Worth an eye" }),
  ).toHaveCount(1);
});

test("HP6 /do is still reachable and the flow is one click from there", async ({
  page,
}) => {
  // The rail merged to one group (feat(nav): landings on View·Add·Analyse) —
  // "Do the work" is no longer a rail label, but /do is still a real page
  // (its pieces are now individual rail children: Track numbers, Sit, Talk).
  await page.goto("/do");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  await expect(
    page.getByRole("link", { name: "Start the full flow" }),
  ).toHaveAttribute("href", "/flow");
});

test("HP7 no praise or streak language on the page", async ({ page }) => {
  await page.goto("/");
  const body = (await page.locator("main").innerText()).toLowerCase();
  for (const word of [
    "streak",
    "well done",
    "keep it up",
    "great job",
    "days in a row",
    "welcome back",
  ]) {
    expect(body, `home says "${word}"`).not.toContain(word);
  }
});

test("HP8 no critical or serious accessibility violations", async ({ page }) => {
  await page.goto("/");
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
