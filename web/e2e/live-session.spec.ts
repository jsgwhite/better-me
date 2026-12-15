import { test, expect, type Page, type Request } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * Gates for the live-session turn loop (docs/PLAN-SESSION-WORKFLOW.md phases
 * 1-2, docs/UI-SESSION-FLOW.md).
 *
 * Driven in SAMPLE input mode: deterministic canned person-turns, no mic, no
 * model. Each test is one machine-checkable claim.
 */

const ROUTE = "/sessions/live";

/**
 * Open the loop ("just start"), and flip on the test-only "Sample input" toggle
 * so the canned "Add a sample turn" button is available. Typing is the default
 * now; the toggle only renders because playwright.config.ts sets the test-only
 * BETTER_ME_SAMPLE_INPUT=on flag (src/lib/flags.ts).
 */
async function justStart(page: Page) {
  await page.getByRole("button", { name: "Start talking" }).click();
  await page.getByRole("checkbox", { name: "Sample input (test)" }).check();
}

/** Open with "No target" so the 6-person-turn wrap fallback is in play. */
async function startAndTakeTurns(page: Page, n: number) {
  await page.goto(ROUTE);
  await page.getByRole("button", { name: "No target" }).click();
  await justStart(page);
  for (let i = 1; i <= n; i++) {
    await page.getByRole("button", { name: "Add a sample turn" }).click();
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
  const toolItems = convo.locator("li", { hasText: "Reflection" });
  for (let i = 0; i < (await toolItems.count()); i++) {
    await expect(toolItems.nth(i).locator("p.whitespace-pre-wrap")).toHaveCount(1);
  }
});

test("L3 with no target, the wrap offer appears only after ~6 turns and can be declined", async ({
  page,
}) => {
  await startAndTakeTurns(page, 5);
  await expect(page.getByText(/want to wrap up/i)).toHaveCount(0);

  await page.getByRole("button", { name: "Add a sample turn" }).click();
  await expect(page.getByText("Reflection", { exact: true })).toHaveCount(6);
  await expect(page.getByText(/want to wrap up/i)).toBeVisible();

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
  await page.getByRole("button", { name: "Wrap up" }).first().click();
  await expect(
    page.getByRole("heading", { name: /before you go/i }),
  ).toBeVisible();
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
  await expect(bridge).toContainText(/\bof \d+ sessions/i);
  await expect(bridge).toContainText(/prompt, not a conclusion/i);
  await bridge.getByRole("button", { name: /dismiss the bridge/i }).click();
  await expect(bridge).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Start talking" }),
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
  const opener = page.getByRole("button", {
    name: /^What would be useful to notice today\?$/,
  });
  const openerText = (await opener.innerText()).trim();
  await opener.click();

  const convo = page.getByRole("list", { name: "Session so far" });
  await expect(convo.getByRole("listitem")).toHaveCount(1);
  await expect(convo.getByText("Reflection", { exact: true })).toHaveCount(1);
  await expect(convo).toContainText(openerText);
  // the loop is ready for the next turn — the input is there
  await expect(page.locator("#turn-draft")).toBeVisible();
});

test("L11 'just start' begins with the person's turn, no seeded turn", async ({
  page,
}) => {
  await page.goto(ROUTE);
  await justStart(page);
  await expect(page.getByRole("list", { name: "Session so far" })).toHaveCount(0);
  await page.getByRole("button", { name: "Add a sample turn" }).click();
  const convo = page.getByRole("list", { name: "Session so far" });
  await expect(convo.getByText("You", { exact: true })).toHaveCount(1);
});

test("L12 the target defaults to 10 min and the strip shows the chosen setup", async ({
  page,
}) => {
  await page.goto(ROUTE);
  await expect(page.getByRole("button", { name: "10 min" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await justStart(page);
  // the muted strip carries the setup, once, and there is no countdown/clock
  await expect(page.getByText("~10 min")).toBeVisible();
  await expect(page.getByText(/\d+:\d\d/)).toHaveCount(0);
});

test("L13 a turn target fires the wrap offer with wording that names it", async ({
  page,
}) => {
  await page.goto(ROUTE);
  await page.getByRole("button", { name: /count turns instead/i }).click();
  await page.getByRole("button", { name: "3 turns" }).click();
  await justStart(page);

  for (let i = 1; i <= 2; i++) {
    await page.getByRole("button", { name: "Add a sample turn" }).click();
    await expect(page.getByText("Reflection", { exact: true })).toHaveCount(i);
  }
  await expect(page.getByText(/3 turns you planned/i)).toHaveCount(0);
  await page.getByRole("button", { name: "Add a sample turn" }).click();
  await expect(page.getByText("Reflection", { exact: true })).toHaveCount(3);
  await expect(page.getByText(/that's the 3 turns you planned/i)).toBeVisible();
});

test("L14 'just listening' warns it is not real listening and echoes as questions", async ({
  page,
}) => {
  await page.goto(ROUTE);
  await page.getByRole("radio", { name: "Just listening" }).click();
  await justStart(page);

  await expect(page.getByText(/not real listening/i)).toBeVisible();
  await page.getByRole("button", { name: "Add a sample turn" }).click();
  const convo = page.getByRole("list", { name: "Session so far" });
  const reply = convo.locator("li", { hasText: "Reflection" }).locator("p.whitespace-pre-wrap");
  await expect(reply).toContainText("?");
  await expect(reply).toContainText(/\byou\b/); // pronoun-flipped
});

test("L15 with a goal set, the close screen asks it back and stores the answer", async ({
  page,
}) => {
  await page.goto(ROUTE);
  await page.getByLabel(/what would make this worth your time/i).fill("stop rehearsing Thursday");
  await justStart(page);
  await page.getByRole("button", { name: "Add a sample turn" }).click();
  await expect(page.getByText("Reflection", { exact: true })).toHaveCount(1);
  await page.getByRole("button", { name: "Wrap up" }).first().click();

  await expect(page.getByText(/you said you wanted/i)).toContainText(
    "stop rehearsing Thursday",
  );
  const note = page.getByLabel(/anything to add about that now/i);
  await note.fill("a little, yeah");
  await note.blur();
  await page.getByRole("button", { name: "End session" }).click();
  await expect(page.getByText(/session ended/i)).toBeVisible();
});

test("L16 wrapping starts an async summary; the marker then opens it inline", async ({
  page,
}) => {
  await startAndTakeTurns(page, 2);
  await page.getByRole("button", { name: "Wrap up" }).first().click();

  // it does not block — "looking over this" shows while the job runs. The
  // stub summary can resolve before Playwright looks, so the ready marker is
  // an equally valid answer to "wrap-up shows progress, never nothing".
  await expect(
    page.getByText(/looking over this session|notes from this session are ready/i),
  ).toBeVisible();

  // then a persistent, non-auto-dismissing "ready" marker
  const marker = page.getByText(/notes from this session are ready/i);
  await expect(marker).toBeVisible();

  await page.getByRole("button", { name: "Open" }).click();
  const card = page.getByRole("region", { name: "Session summary" });
  await expect(card).toBeVisible();
  // the stub summary's topics are the person's own turns, quoted
  await expect(card).toContainText("the clock is the real problem");
});

test("L17 the summary names the goal verbatim and its own provenance", async ({
  page,
}) => {
  await page.goto(ROUTE);
  await page
    .getByLabel(/what would make this worth your time/i)
    .fill("stop rehearsing Thursday");
  await justStart(page);
  await page.getByRole("button", { name: "Add a sample turn" }).click();
  await expect(page.getByText("Reflection", { exact: true })).toHaveCount(1);
  await page.getByRole("button", { name: "Wrap up" }).first().click();
  await expect(
    page.getByText(/notes from this session are ready/i),
  ).toBeVisible();
  await page.getByRole("button", { name: "Open" }).click();

  const card = page.getByRole("region", { name: "Session summary" });
  await expect(card).toContainText("stop rehearsing Thursday");
  await expect(card).toContainText(/not an assessment of you/i);
  await expect(card).toContainText(/generated locally without a model/i);
  // the stub is never kept as though a model had read the session (#65)
  await expect(card).toContainText("Not kept: not a model's reading.");
});

test("L18 a summary that does not come back offers one retry, never a fake", async ({
  page,
}) => {
  await page.goto(`${ROUTE}?summary=error`);
  await justStart(page);
  await page.getByRole("button", { name: "Add a sample turn" }).click();
  await expect(page.getByText("Reflection", { exact: true })).toHaveCount(1);
  await page.getByRole("button", { name: "Wrap up" }).first().click();

  await expect(page.getByText(/didn.t come back/i)).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Session summary" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText(/didn.t come back/i)).toBeVisible();
});

test("L19 a typed turn can be composed and sent without any microphone", async ({
  page,
}) => {
  await page.goto(ROUTE);
  await page.getByRole("button", { name: "No target" }).click();
  await justStart(page);

  // Typing is the default — the draft box is always there.
  const draft = page.locator("#turn-draft");
  await expect(draft).toBeVisible();
  // Send is inert until there is something to say.
  await expect(page.getByRole("button", { name: "Send" })).toBeDisabled();

  await draft.pressSequentially("I keep putting off the hard conversation.");
  await expect(page.getByRole("button", { name: "Send" })).toBeEnabled();
  await page.getByRole("button", { name: "Send" }).click();

  // The turn lands verbatim and draws exactly one reflection back.
  const convo = page.getByRole("list", { name: "Session so far" });
  await expect(
    convo.getByText("I keep putting off the hard conversation."),
  ).toBeVisible();
  await expect(convo.getByText("Reflection", { exact: true })).toHaveCount(1);
  // The box is cleared and ready for the next turn.
  await expect(draft).toHaveValue("");
});

test("L20 a typed draft is editable before it is sent, and nothing goes out on its own", async ({
  page,
}) => {
  await page.goto(ROUTE);
  await page.getByRole("button", { name: "No target" }).click();
  await justStart(page);

  const draft = page.locator("#turn-draft");
  await draft.pressSequentially("worried abut work");
  // Correct the typo in place — the draft is just text until Send.
  await draft.fill("worried about work tonight");

  // No turn has been recorded yet: typing alone sends nothing.
  const convo = page.getByRole("list", { name: "Session so far" });
  await expect(convo.getByText("Reflection", { exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: "Send" }).click();
  await expect(convo.getByText("worried about work tonight")).toBeVisible();
});

/**
 * Count the Next.js server-action round-trips (POSTs carrying a `next-action`
 * header) that have not finished yet.
 *
 * Why L7 needs this: the first turn calls the `startLiveSession` action, which
 * revalidates. The action's response carries a fresh RSC tree, and with
 * streaming metadata React can commit that tree (dropping the old <title>)
 * before the metadata chunk arrives and re-adds it. An axe scan that lands in
 * that gap reports `document-title` (serious). Waiting for every action to
 * finish and the title to be back is the real condition; no timer is involved.
 */
function trackServerActions(page: Page): () => number {
  let inFlight = 0;
  const isAction = (r: Request) =>
    r.method() === "POST" && r.headers()["next-action"] !== undefined;
  page.on("request", (r) => {
    if (isAction(r)) inFlight++;
  });
  const done = (r: Request) => {
    if (isAction(r)) inFlight--;
  };
  page.on("requestfinished", done);
  page.on("requestfailed", done);
  return () => inFlight;
}

test("L7 no critical or serious a11y violations across the loop", async ({
  page,
}) => {
  const actionsInFlight = trackServerActions(page);
  const scan = async (stage: string) => {
    // Let the document settle first (see trackServerActions). The scan itself
    // is unchanged: same tags, same critical/serious bar.
    await expect.poll(actionsInFlight).toBe(0);
    await expect(page).toHaveTitle(/\S/);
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
  await scan("opening + setup");
  await startAndTakeTurns(page, 2);
  await scan("mid-loop");
  await page.getByRole("button", { name: "Wrap up" }).first().click();
  await scan("wrapping");
});

test("L21 wrapping up a live session keeps it in the sessions list", async ({
  page,
}) => {
  await page.goto("/sessions");
  const before = await page.getByRole("heading", { level: 2 }).count();

  await page.goto(ROUTE);
  await page.getByRole("button", { name: "No target" }).click();
  await justStart(page);
  await page.getByRole("button", { name: "Add a sample turn" }).click();
  await page.getByRole("button", { name: "Wrap up" }).first().click();
  await page.getByRole("button", { name: "End session" }).click();
  await expect(page.getByText(/session ended/i)).toBeVisible();
  // The write is awaited and its outcome stated, so the gate waits on the
  // confirmation rather than on a timer. A fire-and-forget save used to need a
  // waitForTimeout here, which meant the test could pass while the save failed.
  await expect(page.getByText(/It is kept in your sessions list\./)).toBeVisible();

  await page.goto("/sessions");
  await expect(page.getByRole("heading", { level: 2 })).toHaveCount(before + 1);
});

test("L27 the summary job is told which session row to keep against, and a stub is not kept on it", async ({
  page,
}) => {
  // The live path needs a real model, so CI cannot drive it. What it can pin:
  // the wrap-up sends the session's row id to the summary job (the wiring the
  // live path keeps against), and with no model nothing is kept, so the
  // session page shows the person's words and no "model's reading".
  //
  // The row is opened by a server action fired on the first thing said. That
  // action is held back here so Wrap up is pressed before it returns: the
  // summary job must wait for the row rather than go out without its id.
  let opened = false;
  await page.route(`**${ROUTE}`, async (route) => {
    const req = route.request();
    if (req.method() === "POST" && req.headers()["next-action"]) {
      await new Promise((r) => setTimeout(r, 1500));
      opened = true;
    }
    await route.continue();
  });
  await page.goto(ROUTE);
  await page.getByRole("button", { name: "No target" }).click();
  await justStart(page);
  await page.getByRole("button", { name: "Add a sample turn" }).click();
  const summaryCall = page.waitForRequest("**/api/session-summary");
  await page.getByRole("button", { name: "Wrap up" }).first().click();
  expect(opened, "Wrap up was pressed while the row was still opening").toBe(false);
  const sent = (await summaryCall).postDataJSON() as { storeId?: unknown };
  await page.unroute(`**${ROUTE}`);
  expect(typeof sent.storeId, "the summary job needs the row id").toBe("string");
  const storeId = sent.storeId as string;

  await page.getByRole("button", { name: "End session" }).click();
  await expect(page.getByText(/It is kept in your sessions list\./)).toBeVisible();

  await page.goto(`/sessions/${storeId}`);
  await expect(page.getByRole("heading", { name: "What you said" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /model.s reading/i })).toHaveCount(0);
});

test("L22 an issue raised during a session is attached to that session", async ({
  page,
}) => {
  // The session row exists from the moment the loop opens, so a capture made
  // while it is running can carry its id. Before that it was orphaned by
  // construction: the row did not exist until the session closed.
  const statement = `the clock by the bed ${Date.now()}`;

  await page.goto(ROUTE);
  await page.getByRole("button", { name: "No target" }).click();
  await justStart(page);
  await page.getByRole("button", { name: "Add a sample turn" }).click();
  await page.getByRole("button", { name: "Wrap up" }).first().click();

  // raise it from the wrap-up capture
  await page.getByRole("button", { name: "Issue", exact: true }).click();
  await page.getByRole("textbox").last().fill(statement);
  await page.getByRole("button", { name: /Raise it|Keep it/ }).first().click();

  await page.getByRole("button", { name: "End session" }).click();
  await expect(page.getByText(/It is kept in your sessions list\./)).toBeVisible();

  // it shows on that session's own detail, under what was raised
  await page.goto("/sessions");
  await page.getByRole("link", { name: /Session \d/ }).first().click();
  const raised = page.locator("section", {
    has: page.getByRole("heading", { name: "Raised during this session" }),
  });
  await expect(raised.getByText(statement)).toBeVisible();
});

test("L23 a tool move names the lens it worked through, and only when it has one", async ({
  page,
}) => {
  /*
   * M2. The cue table was ALREADY choosing a therapeutic lens — by whichever
   * regex matched first — and never saying so. This asserts the session now
   * names it.
   *
   * The three canned turns are chosen to exercise both lenses and the neither
   * case: turn 1 matches no cue (grounding, no lens), turn 2 names worry
   * (behavioural), turn 3 contains a "should" (cognitive).
   */
  await startAndTakeTurns(page, 3);
  const convo = page.getByRole("list", { name: "Session so far" });
  const toolItems = convo.locator("li", { hasText: "Reflection" });

  await expect(toolItems.nth(1)).toContainText("Behavioural");
  await expect(toolItems.nth(2)).toContainText("Cognitive");

  // the grounding move belongs to neither lens and must not claim one
  await expect(toolItems.nth(0)).not.toContainText("Behavioural");
  await expect(toolItems.nth(0)).not.toContainText("Cognitive");

  // and it is not labelled "unclassified" either — no label at all
  await expect(toolItems.nth(0)).not.toContainText("nclassified");
});

test("L24 an approach can be leaned toward, defaulting to no preference", async ({
  page,
}) => {
  /*
   * M3. The lean is a nudge, not a mode — so the default must be visibly "no
   * preference", and the copy must not let the control read as picking a
   * treatment.
   */
  await page.goto(ROUTE);
  const group = page.getByRole("radiogroup", { name: "Approach to try first" });
  await expect(group).toBeVisible();

  // default: no preference, and the blurb says approaches are not preferred
  await expect(
    group.getByRole("radio", { name: "No preference" }),
  ).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("with no approach preferred")).toBeVisible();

  // choosing one says plainly that it orders rather than rules out
  await group.getByRole("radio", { name: "Behavioural" }).click();
  await expect(
    group.getByRole("radio", { name: "Behavioural" }),
  ).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("it does not rule anything out")).toBeVisible();

  // and the chosen lean is carried into the session's own strip
  await justStart(page);
  await expect(page.getByText("behavioural first")).toBeVisible();
});

test("L25 changing the approach mid-session is recorded in the session itself", async ({
  page,
}) => {
  /*
   * M5. WHEN someone abandons an approach is often the most interesting thing
   * in a session, and it is lost entirely if the lean is only a setting. So
   * the change appends a turn, in sequence with everything else.
   */
  /*
   * NOT startAndTakeTurns: that helper picks "No target", which leaves the
   * setup bare — and the strip hides itself when there is nothing to show, so
   * there would be no "edit" to open. Keep the default target so the strip is
   * on screen.
   */
  await page.goto(ROUTE);
  await justStart(page);
  await page.getByRole("button", { name: "Add a sample turn" }).click();
  const convo = page.getByRole("list", { name: "Session so far" });
  await expect(convo.getByText("Reflection", { exact: true })).toHaveCount(1);
  await expect(convo.getByText("Approach changed")).toHaveCount(0);

  // switch, from the strip's own edit control
  await page.getByRole("button", { name: "edit", exact: true }).click();
  await page
    .getByRole("radiogroup", { name: "Approach to try first" })
    .getByRole("radio", { name: "Behavioural" })
    .click();

  // it lands in the transcript, naming the new approach
  const note = convo.locator("li", { hasText: "Approach changed" });
  await expect(note).toHaveCount(1);
  await expect(note).toContainText("behavioural");

  // and it is a note, not a counsellor move: it does not offer to be spoken,
  // and it is not counted as a reflection
  await expect(note.getByRole("button", { name: "Speak this" })).toHaveCount(0);
  await expect(convo.getByText("Reflection", { exact: true })).toHaveCount(1);
});

test("L26 'just listening' does not offer an approach it never consults", async ({
  page,
}) => {
  // ELIZA echoes grammar back and never reads the lean. Showing the control
  // would be offering a choice that does nothing.
  await page.goto(ROUTE);
  await expect(
    page.getByRole("radiogroup", { name: "Approach to try first" }),
  ).toBeVisible();

  await page
    .getByRole("radiogroup", { name: "Today is for" })
    .getByRole("radio", { name: "Just listening" })
    .click();

  await expect(
    page.getByRole("radiogroup", { name: "Approach to try first" }),
  ).toHaveCount(0);
  await expect(page.getByText("there is nothing to choose here")).toBeVisible();
});
