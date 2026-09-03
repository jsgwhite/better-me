import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * Gates for the live-session turn loop (docs/PLAN-SESSION-WORKFLOW.md phase 1).
 *
 * Driven in SAMPLE input mode: deterministic canned person-turns, no mic, no
 * model. Each test is one machine-checkable claim.
 */

const ROUTE = "/sessions/live";

async function startAndTakeTurns(page: Page, n: number) {
  await page.goto(ROUTE);
  await page.getByRole("button", { name: "Just start talking" }).click();
  for (let i = 1; i <= n; i++) {
    await page.getByRole("button", { name: "Add a sample turn" }).click();
    // wait for the tool's reply to that turn before the next turn
    await expect(page.getByText("Reflection", { exact: true })).toHaveCount(i);
  }
}

test("L1 the route renders with its heading", async ({ page }) => {
  const res = await page.goto(ROUTE);
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Live session",
  );
});

test("L2 three person-turns each draw exactly one tool move back", async ({
  page,
}) => {
  await startAndTakeTurns(page, 3);
  const convo = page.getByRole("list", { name: "Session so far" });
  await expect(convo.getByText("You", { exact: true })).toHaveCount(3);
  await expect(convo.getByText("Reflection", { exact: true })).toHaveCount(3);
  // one move = one reflection paragraph per tool turn, never a stacked list
  const toolItems = convo.locator("li", { hasText: "Reflection" });
  for (let i = 0; i < (await toolItems.count()); i++) {
    await expect(
      toolItems.nth(i).locator("p.whitespace-pre-wrap"),
    ).toHaveCount(1);
  }
});

test("L3 the wrap-up offer appears only after ~6 turns and can be declined", async ({
  page,
}) => {
  await startAndTakeTurns(page, 5);
  await expect(page.getByText(/want to wrap up/i)).toHaveCount(0);

  await page.getByRole("button", { name: "Add a sample turn" }).click();
  await expect(page.getByText("Reflection", { exact: true })).toHaveCount(6);
  await expect(page.getByText(/want to wrap up/i)).toBeVisible();

  // "Keep going" dismisses it and the loop continues
  await page.getByRole("button", { name: "Keep going" }).click();
  await expect(page.getByText(/want to wrap up/i)).toHaveCount(0);
  await page.getByRole("button", { name: "Add a sample turn" }).click();
  await expect(page.getByText("Reflection", { exact: true })).toHaveCount(7);
  await expect(page.getByText(/want to wrap up/i)).toHaveCount(0);
});

test("L4 wrap up shows the person's own words then ends the session", async ({
  page,
}) => {
  await startAndTakeTurns(page, 2);
  await page
    .getByRole("button", { name: "Wrap up" })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: /before you go/i }),
  ).toBeVisible();
  // the recap is the person's own words
  await expect(page.getByLabel("Your words this session")).toContainText(
    "the clock is the real problem",
  );
  await page.getByRole("button", { name: "End session" }).click();
  await expect(page.getByText(/session ended/i)).toBeVisible();
});

test("L5 nothing from the session is written to browser storage", async ({
  page,
}) => {
  await startAndTakeTurns(page, 3);
  await page.getByRole("button", { name: "Wrap up" }).first().click();
  await page.getByRole("button", { name: "End session" }).click();

  const dumped = await page.evaluate(() => {
    const grab = (s: Storage) =>
      Object.keys(s).map((k) => `${k}=${s.getItem(k) ?? ""}`);
    return [...grab(localStorage), ...grab(sessionStorage)].join("\n");
  });
  for (const leak of ["deadline", "clock", "worry", "exhausted", "phone"]) {
    expect(
      dumped.toLowerCase().includes(leak),
      `"${leak}" reached browser storage:\n${dumped}`,
    ).toBe(false);
  }
});

test("L6 the read-aloud preference persists as a namespaced setting only", async ({
  page,
}) => {
  await page.goto(ROUTE);
  await page.getByLabel("Read replies aloud").check();

  const settings = await page.evaluate(() =>
    Object.fromEntries(
      Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)]),
    ),
  );
  expect(settings["betterme.settings.autoSpeak"]).toBe("true");
  // the ONLY thing in storage is that one preference key
  expect(Object.keys(settings)).toEqual(["betterme.settings.autoSpeak"]);

  await page.reload();
  await expect(page.getByLabel("Read replies aloud")).toBeChecked();
});

test("L8 a returning session opens with a dismissible bridge stating n of N", async ({
  page,
}) => {
  await page.goto(ROUTE);
  const bridge = page.getByRole("region", {
    name: /bridge from your recent sessions/i,
  });
  await expect(bridge).toBeVisible();
  // names a recurring topic and states its sample size honestly
  await expect(bridge).toContainText(/\bof \d+ sessions/i);
  await expect(bridge).toContainText(/prompt, not a conclusion/i);
  // dismissible in one action
  await bridge.getByRole("button", { name: /dismiss the bridge/i }).click();
  await expect(bridge).toHaveCount(0);
  // openers and "just start" are still there
  await expect(
    page.getByRole("button", { name: "Just start talking" }),
  ).toBeVisible();
});

test("L9 a first session shows orientation, never a fabricated bridge", async ({
  page,
}) => {
  await page.goto(`${ROUTE}?first=1`);
  await expect(
    page.getByRole("region", { name: /bridge from your recent sessions/i }),
  ).toHaveCount(0);
  const orient = page.getByRole("region", {
    name: /first session orientation/i,
  });
  await expect(orient).toBeVisible();
  await expect(orient).toContainText(/not therapy/i);
  await expect(orient).toContainText(/crisis/i);
});

test("L10 choosing an opener seeds it as the tool's first turn", async ({
  page,
}) => {
  await page.goto(ROUTE);
  const opener = page
    .getByRole("button", { name: /^What would be useful to notice today\?$/ });
  const openerText = (await opener.innerText()).trim();
  await opener.click();

  const convo = page.getByRole("list", { name: "Session so far" });
  // exactly one turn so far, and it's the tool speaking the opener
  await expect(convo.getByRole("listitem")).toHaveCount(1);
  await expect(convo.getByText("Reflection", { exact: true })).toHaveCount(1);
  await expect(convo).toContainText(openerText);
  // it's still the person's move — the sample-turn control is available
  await expect(
    page.getByRole("button", { name: "Add a sample turn" }),
  ).toBeVisible();
});

test("L11 'just start' begins with the person's turn, no seeded turn", async ({
  page,
}) => {
  await page.goto(ROUTE);
  await page.getByRole("button", { name: "Just start talking" }).click();
  await expect(page.getByRole("list", { name: "Session so far" })).toHaveCount(0);
  await page.getByRole("button", { name: "Add a sample turn" }).click();
  const convo = page.getByRole("list", { name: "Session so far" });
  await expect(convo.getByText("You", { exact: true })).toHaveCount(1);
});

test("L7 no critical or serious a11y violations across the loop", async ({
  page,
}) => {
  const scan = async (stage: string) => {
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    const bad = results.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    );
    if (bad.length) {
      console.error(stage, bad.map((v) => `${v.impact}: ${v.id}`).join("\n"));
    }
    expect(bad, `a11y violations (${stage})`).toHaveLength(0);
  };

  await page.goto(ROUTE);
  await scan("opening");
  await startAndTakeTurns(page, 2);
  await scan("mid-loop");
  await page.getByRole("button", { name: "Wrap up" }).first().click();
  await scan("wrapping");
});
