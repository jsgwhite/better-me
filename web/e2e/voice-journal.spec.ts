import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * Gates for the voice-journal spike (docs/SPIKE-VOICE.md).
 *
 * The flow is driven in SAMPLE mode: a fixed transcript, no microphone, no
 * subprocess. That makes every step deterministic and CI-safe. The real
 * microphone → whisper-cli path is exercised by hand on a Mac, not here — a
 * headless browser has no voice to transcribe.
 *
 * Same rule as the other gate files: each test is one machine-checkable claim.
 */

const ROUTE = "/sessions/voice";

/** Walk the sample flow up to a saved entry with two lines showing. */
async function saveASampleEntry(page: import("@playwright/test").Page) {
  await page.goto(ROUTE);
  await page.getByRole("button", { name: "Start sample recording" }).click();
  await page.getByRole("button", { name: "Stop recording" }).click();
  await page.getByRole("button", { name: "Transcribe" }).click();
  await expect(page.getByText("Save entry")).toBeVisible();
  await page.getByRole("button", { name: "Save entry" }).click();
  await expect(
    page.getByRole("region", { name: "Saved journal entry" }),
  ).toBeVisible();
}

test("V1 the route renders with its own heading", async ({ page }) => {
  const res = await page.goto(ROUTE);
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Voice journal",
  );
});

test("V2 the route stands on its own outside the rail", async ({ page }) => {
  // The voice journal was an early spike. It still works, but it is not one of
  // the four places the rail offers, so it is reached by URL rather than by a
  // rail entry that would make the menu longer than the app.
  const res = await page.goto("/sessions/voice");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Voice journal",
  );
  await expect(
    page.getByRole("navigation").getByRole("link", { name: "Voice journal" }),
  ).toHaveCount(0);
});

test("V3 sample mode is the default and says nothing is uploaded", async ({
  page,
}) => {
  await page.goto(ROUTE);
  await expect(
    page.getByRole("button", { name: "Sample data" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByText(/No microphone is accessed and nothing is uploaded/i),
  ).toBeVisible();
  // The microphone option is present whether or not this machine has whisper.
  await expect(
    page.getByRole("button", { name: /Microphone/ }),
  ).toBeVisible();
});

test("V4 record → transcribe → save produces an editable entry", async ({
  page,
}) => {
  await saveASampleEntry(page);
  const region = page.getByRole("region", { name: "Saved journal entry" });
  // The fixed sample transcript has three lines.
  const lines = region.locator("p.whitespace-pre-wrap");
  expect(await lines.count()).toBeGreaterThanOrEqual(3);
});

test("V5 an appended note is a new line, never merged into an old one", async ({
  page,
}) => {
  await saveASampleEntry(page);
  const region = page.getByRole("region", { name: "Saved journal entry" });
  const before = await region.locator("p.whitespace-pre-wrap").count();

  await page.getByRole("button", { name: "+ Append a note" }).click();
  await page
    .getByLabel("Add to this entry")
    .fill("A separate afterthought.");
  await page.getByRole("button", { name: "Append note" }).click();

  const after = region.locator("p.whitespace-pre-wrap");
  expect(await after.count()).toBe(before + 1);
  await expect(region.getByText("A separate afterthought.")).toBeVisible();
  await expect(region.getByText(/^added /)).toBeVisible();
});

test("V6 editing a line keeps the original transcript visible", async ({
  page,
}) => {
  await saveASampleEntry(page);
  const region = page.getByRole("region", { name: "Saved journal entry" });

  const originalFirst = (
    await region.locator("p.whitespace-pre-wrap").first().innerText()
  ).trim();

  await region.getByRole("button", { name: "Edit this line" }).first().click();
  await page.getByLabel("Correct this line").fill("Corrected first line.");
  await page.getByRole("button", { name: "Save edit" }).click();

  await expect(region.getByText("Corrected first line.")).toBeVisible();
  await expect(
    region.getByText(new RegExp(`edited from:.*${originalFirst.slice(0, 12)}`)),
  ).toBeVisible();
});

test("V7 a scripted reflection with a read-aloud control appears", async ({
  page,
}) => {
  await saveASampleEntry(page);
  const reply = page.getByRole("region", { name: "Scripted counsellor reply" });
  await expect(reply).toBeVisible();
  await expect(reply.getByText(/not written by an AI/i)).toBeVisible();
  await expect(
    reply.getByRole("button", { name: /Speak the reply aloud/i }),
  ).toBeEnabled();
});

test("V8 nothing from the entry is written to browser storage", async ({
  page,
}) => {
  await saveASampleEntry(page);
  await page.getByRole("button", { name: "+ Append a note" }).click();
  await page.getByLabel("Add to this entry").fill("private afterthought");
  await page.getByRole("button", { name: "Append note" }).click();

  const dumped = await page.evaluate(() => {
    const grab = (s: Storage) =>
      Object.keys(s).map((k) => `${k}=${s.getItem(k) ?? ""}`);
    return [...grab(localStorage), ...grab(sessionStorage)].join("\n");
  });

  for (const leak of ["worried", "evidence", "afterthought", "sleep"]) {
    expect(
      dumped.toLowerCase().includes(leak),
      `"${leak}" reached browser storage:\n${dumped}`,
    ).toBe(false);
  }
});

test("V9 no critical or serious a11y violations, idle and after save", async ({
  page,
}) => {
  for (const stage of ["idle", "saved"] as const) {
    if (stage === "idle") {
      await page.goto(ROUTE);
    } else {
      await saveASampleEntry(page);
    }
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    const bad = results.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    );
    if (bad.length) {
      console.error(
        stage,
        bad.map((v) => `${v.impact}: ${v.id} — ${v.help}`).join("\n"),
      );
    }
    expect(bad, `a11y violations (${stage})`).toHaveLength(0);
  }
});
