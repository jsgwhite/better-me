import { test, expect, type Page } from "@playwright/test";

/**
 * The natural-language helper. Server-side parsing and gating are unit-tested
 * (entity-proposal*.test.ts); here the model reply is mocked at the network so
 * the UI claims are checked deterministically: nothing is written until Create,
 * Discard writes nothing, a distress reply shows crisis copy, a rejected reply
 * says nothing was saved.
 */

const known = { goals: [], habits: [] };

/** ⌘K only works once the launcher has hydrated and attached its listener. */
async function pressShortcut(page: Page) {
  await expect(page.getByTestId("helper-launcher")).toHaveAttribute("data-ready", "true");
  await page.keyboard.press("Control+k");
}

async function open(page: Page) {
  await page.goto("/plans");
  await pressShortcut(page);
  await expect(page.getByRole("dialog", { name: "Ask the helper" })).toBeVisible();
}

async function propose(page: Page, text: string) {
  await page.getByLabel("What do you want to set up?").fill(text);
  await page.getByRole("button", { name: "Propose" }).click();
}

test("EH1 the shortcut and the rail button both open the helper", async ({ page }) => {
  await open(page);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByTestId("helper-launcher").click();
  await expect(page.getByRole("dialog", { name: "Ask the helper" })).toBeVisible();
});

test("EH2 a proposal shows cards and writes nothing until Create", async ({ page }) => {
  const title = `Ring the dentist ${Date.now()}`;
  await page.route("**/api/entity-proposal", (route) =>
    route.fulfill({
      json: {
        items: [{ ref: "n1", kind: "todo", title, dueOn: null, goalRef: null, habitRefs: [] }],
        questions: ["Which day?"],
        notes: [],
        known,
      },
    }),
  );
  await open(page);
  await propose(page, "a todo to ring the dentist");
  await expect(page.getByTestId("proposal-card")).toHaveCount(1);
  await expect(page.getByText("Which day?")).toBeVisible();

  // not written yet
  await page.goto("/plans");
  await expect(page.getByText(title)).toHaveCount(0);

  await pressShortcut(page);
  await propose(page, "a todo to ring the dentist");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByText("Created.")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.getByText(title)).toBeVisible();
});

test("EH3 Discard writes nothing", async ({ page }) => {
  const title = `Never saved ${Date.now()}`;
  await page.route("**/api/entity-proposal", (route) =>
    route.fulfill({ json: { items: [{ ref: "n1", kind: "goal", statement: title, targetDate: null, habitRefs: [] }], questions: [], notes: [], known } }),
  );
  await open(page);
  await propose(page, "a goal to be saved never");
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(page.getByText("Discarded — nothing was saved.")).toBeVisible();
  await page.goto("/plans");
  await expect(page.getByText(title)).toHaveCount(0);
});

test("EH4 a habit needs a kind chosen before it can be created", async ({ page }) => {
  await page.route("**/api/entity-proposal", (route) =>
    route.fulfill({ json: { items: [{ ref: "n1", kind: "habit", name: `Stretching ${Date.now()}`, valueKind: null }], questions: [], notes: [], known } }),
  );
  await open(page);
  await propose(page, "track stretching");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("choose what kind of habit");
  await page.getByLabel("Kind of habit").selectOption("bool");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByText("Created.")).toBeVisible();
});

test("EH5 a todo waits for the goal proposed alongside it", async ({ page }) => {
  await page.route("**/api/entity-proposal", (route) =>
    route.fulfill({
      json: {
        items: [
          { ref: "n1", kind: "goal", statement: `Fitter ${Date.now()}`, targetDate: null, habitRefs: [] },
          { ref: "n2", kind: "todo", title: `Join gym ${Date.now()}`, dueOn: null, goalRef: "n1", habitRefs: [] },
        ],
        questions: [], notes: [], known,
      },
    }),
  );
  await open(page);
  await propose(page, "get fitter, join a gym");
  const cards = page.getByTestId("proposal-card");
  await expect(cards.nth(1)).toContainText("n1 (not yet created)");
  await expect(cards.nth(1).getByRole("button", { name: "Create" })).toBeDisabled();
  await cards.nth(0).getByRole("button", { name: "Create" }).click();
  await expect(cards.nth(1).getByRole("button", { name: "Create" })).toBeEnabled();
});

test("EH6 distress shows the crisis copy, not cards", async ({ page }) => {
  await page.route("**/api/entity-proposal", (route) => route.fulfill({ json: { rejected: true, reason: "distress" } }));
  await open(page);
  await propose(page, "I feel worthless");
  await expect(page.getByText(/1737/)).toBeVisible();
  await expect(page.getByTestId("proposal-card")).toHaveCount(0);
});

test("EH7 a rejected answer says so and keeps nothing", async ({ page }) => {
  await page.route("**/api/entity-proposal", (route) => route.fulfill({ json: { rejected: true, reason: "bad_id" } }));
  await open(page);
  await propose(page, "a goal to be fit");
  await expect(page.getByText(/could not be used; nothing was saved/)).toBeVisible();
});

test("EH8 with no model configured the helper says so", async ({ page }) => {
  await open(page);
  await propose(page, "a todo to ring the dentist");
  await expect(page.getByText("No model is configured for this app yet.")).toBeVisible();
});
