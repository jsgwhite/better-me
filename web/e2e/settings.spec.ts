import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * Gates for /settings.
 *
 * The claim that matters most here is negative: an API key typed into this
 * page must never appear in anything the browser downloads. G-P1 already walks
 * loaded scripts for key-shaped strings; ST3 does it again after actually
 * saving one, which is the only way to catch a leak that only exists once a
 * value is stored.
 */

const ROUTE = "/settings";
const FAKE_KEY = "sk-testonly0000000000000000000000000000000000";

test("ST1 the route renders and says where the data lives", async ({ page }) => {
  const res = await page.goto(ROUTE);
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
  await expect(page.getByText("Storage")).toBeVisible();
  // one of the two honest answers, never neither
  await expect(
    page.getByText(/A SQLite file on this machine|Built-in sample data/),
  ).toBeVisible();
  await expect(page.getByText(/^(saving|read-only)$/)).toBeVisible();
});

test("ST2 every toggle states what happens while it is off", async ({ page }) => {
  await page.goto(ROUTE);
  const offLines = page.getByText(/^While off:/);
  expect(await offLines.count()).toBeGreaterThan(2);
  // the model features are off by default — nothing costs money unasked
  await expect(
    page.getByRole("button", { name: /Turn on Let a model write/ }),
  ).toBeVisible();
});

test("ST3 a saved API key never reaches the browser", async ({ page }) => {
  // Settings now stores a key PER PROVIDER (Anthropic, Google, ...) — this
  // gate exercises the Anthropic card specifically, scoped by its own list
  // item, so it does not collide with the identical "set"/"not set" badge and
  // "Remove the stored key" button the Google card also renders.
  const scripts: { url: string; body: string }[] = [];
  page.on("response", async (r) => {
    if (r.url().endsWith(".js") && r.status() === 200) {
      try {
        scripts.push({ url: r.url(), body: await r.text() });
      } catch {
        /* stream already consumed */
      }
    }
  });

  await page.goto(ROUTE);
  const card = page.getByRole("listitem").filter({ hasText: "Anthropic" });
  const field = card.getByLabel("Anthropic API key");
  if (await field.isDisabled()) test.skip(true, "store is read-only here");

  await field.fill(FAKE_KEY);
  await card.getByRole("button", { name: "Save" }).click();

  // it is stored...
  await expect(card.getByText("set", { exact: true })).toBeVisible();
  // ...and it is not in the DOM
  expect(await page.content()).not.toContain(FAKE_KEY);

  // ...and not in any script the page loaded
  await page.reload();
  await page.waitForLoadState("domcontentloaded");
  for (const s of scripts) {
    expect(s.body.includes(FAKE_KEY), `key leaked into ${s.url}`).toBe(false);
  }

  // and it can be removed again
  await card.getByRole("button", { name: "Remove the stored key" }).click();
  await expect(card.getByText("not set")).toBeVisible();
});

test("ST4 no critical or serious accessibility violations", async ({ page }) => {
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
