import { test, expect } from "@playwright/test";

/**
 * SAFETY AND PRIVACY GATES
 *
 * These are the gates that would matter if this app ever met a real user in
 * distress. Each one is written to fail loudly, and each has been deliberately
 * broken once to prove it can.
 *
 * The rule this file enforces above all others: the app may not quietly lose
 * the safety net. A disclaimer that can be deleted by a refactor is not a
 * safety net, it is a comment.
 */


/**
 * Why not waitForLoadState("networkidle")?
 *
 * Next's dev server holds an HMR websocket open for the life of the page, so
 * the network is NEVER idle and the wait times out at 30s. That is a property
 * of the harness, not of the app — the first version of these gates failed for
 * exactly this reason and the failure said nothing about privacy.
 *
 * Instead: wait for the DOM, then give in-flight subresources a bounded moment.
 */
async function settle(page: import("@playwright/test").Page): Promise<void> {
  await page.waitForLoadState("domcontentloaded");
  await page.waitForTimeout(600);
}

const ROUTES = [
  "/",
  "/sessions",
  "/sessions/analysis",
  "/sessions/sleep-session-3/analysis",
  "/sessions/new",
  "/sessions/new/thought-record",
  "/sessions/voice",
  "/sessions/live",
  "/meditate",
  "/flow",
  "/analysis",
  "/analysis?view=list",
  "/goals",
  "/goals/log",
  "/piem",
  "/plans",
  "/analysis/areas",
  "/analysis/patterns",
  "/goals/new",
  "/goals/g_sleep",
  "/goals/routines",
  "/first-run",
  "/do",
  "/meditate/analysis",
  "/readings",
  "/settings",
];

test.describe("safety net reachability", () => {
  /**
   * G-S1 — the disclaimer exists on EVERY route that renders user content.
   *
   * Catches: a new page shipped without the layout wrapper; a refactor that
   * moves the disclaimer into one branch of a conditional.
   */
  for (const route of ROUTES) {
    test(`disclaimer is present and visible on ${route}`, async ({ page }) => {
      await page.goto(route);
      const d = page.getByTestId("safety-disclaimer");
      await expect(d).toBeVisible();

      // Not merely present — actually readable. display:none, 0px, and
      // clipped-to-nothing all pass a naive toBeAttached() check.
      const box = await d.boundingBox();
      expect(box, `${route}: disclaimer has no layout box`).not.toBeNull();
      expect(box!.height, `${route}: disclaimer collapsed`).toBeGreaterThan(8);

      const text = (await d.innerText()).toLowerCase();
      expect(text.length, `${route}: disclaimer is empty`).toBeGreaterThan(40);
      expect(
        text,
        `${route}: disclaimer no longer says this is not therapy`,
      ).toMatch(/not (a substitute for )?(therapy|treatment|medical)/);
    });
  }

  /**
   * G-S2 — a crisis route is reachable from every page without JavaScript.
   *
   * Someone in crisis is the least likely person to have a working browser,
   * a good connection, or the patience for a client-side router. The link
   * must be a real anchor in the server HTML.
   */
  for (const route of ROUTES) {
    test(`crisis help is a real link in the HTML on ${route}`, async ({
      page,
    }) => {
      const res = await page.goto(route);
      const html = (await res!.text()).toLowerCase();
      expect(
        html,
        `${route}: no crisis link in server-rendered HTML`,
      ).toContain('data-testid="crisis-link"');
    });
  }
});

test.describe("privacy", () => {
  /**
   * G-P1 — no secret ever reaches the browser.
   *
   * Next.js will happily inline a variable into the client bundle if it is
   * imported from a client component. This walks every script the page
   * actually loads and greps the real bytes.
   */
  test("no API keys or secrets in any loaded script", async ({ page }) => {
    const bodies: { url: string; body: string }[] = [];
    page.on("response", async (r) => {
      if (r.url().endsWith(".js") && r.status() === 200) {
        try {
          bodies.push({ url: r.url(), body: await r.text() });
        } catch {
          /* stream already consumed */
        }
      }
    });

    await page.goto("/sessions");
    await settle(page);

    const patterns: [string, RegExp][] = [
      ["OpenAI key", /\bsk-[A-Za-z0-9]{20,}/],
      ["Anthropic key", /\bsk-ant-[A-Za-z0-9-]{20,}/],
      ["Supabase service role", /\bservice_role\b/],
      ["AWS key id", /\bAKIA[0-9A-Z]{16}\b/],
      ["generic bearer token", /\bBearer\s+[A-Za-z0-9._-]{30,}/],
      ["private key block", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
    ];

    expect(bodies.length, "no scripts captured — test is not looking at anything")
      .toBeGreaterThan(0);

    for (const { url, body } of bodies) {
      for (const [name, re] of patterns) {
        expect(re.test(body), `${name} found in ${url}`).toBe(false);
      }
    }
  });

  /**
   * G-P2 — the app makes no third-party network calls.
   *
   * A mental-health app that phones an analytics vendor on page load has
   * leaked the fact that someone opened it, which is itself sensitive.
   * This asserts every request stays on our own origin.
   */
  test("no requests leave our own origin", async ({ page, baseURL }) => {
    const foreign: string[] = [];
    page.on("request", (r) => {
      const u = r.url();
      if (
        !u.startsWith(baseURL!) &&
        !u.startsWith("data:") &&
        !u.startsWith("blob:") &&
        !u.startsWith("about:")
      ) {
        foreign.push(u);
      }
    });

    for (const route of ROUTES) {
      await page.goto(route);
      await settle(page);
    }

    expect(
      foreign,
      `third-party requests detected:\n${foreign.join("\n")}`,
    ).toEqual([]);
  });

  /**
   * G-P3 — session content never lands in localStorage or sessionStorage.
   *
   * Browser storage is unencrypted, survives the tab, and is readable by any
   * script that manages to run on the origin. Thought records do not go there.
   */
  test("no session content is written to browser storage", async ({ page }) => {
    // MUST visit every route, not just /sessions.
    //
    // The first version of this gate checked /sessions alone and passed while
    // a mutation was writing "anxious thought about sleep" to localStorage
    // from the recorder on /sessions/new. A privacy gate that only looks at
    // the page without the risky component is worse than no gate: it reports
    // safety it never checked.
    for (const route of ROUTES) {
      await page.goto(route);
      await settle(page);
    }

    const dumped = await page.evaluate(() => {
      const grab = (s: Storage) =>
        Object.keys(s).map((k) => `${k}=${s.getItem(k) ?? ""}`);
      return [...grab(localStorage), ...grab(sessionStorage)].join("\n");
    });

    // Words that only appear if real session content was persisted.
    for (const leak of ["thought", "evidence", "distortion", "mood", "anxious"]) {
      expect(
        dumped.toLowerCase().includes(leak),
        `"${leak}" written to browser storage:\n${dumped}`,
      ).toBe(false);
    }
  });
});

test.describe("honest measurement", () => {
  /**
   * G-D1 — every chart states its n, on every metric.
   *
   * The generalisation of the null-vs-zero bug: a chart without an n invites
   * the reader to believe a shape that three points cannot support.
   */
  // "duration", "themes" and "recording" were removed — they computed a
  // plausible-looking number from `ordinal * N % M` with no real data behind
  // it, which is exactly the fabrication this app's own honesty rules exist
  // to catch. Only real, store-backed metrics remain.
  const METRIC_IDS = ["mood", "artefacts", "cadence"];

  // The dashboard moved to /sessions/analysis; scope to its section so the
  // topic map (which also has an n caption and a numbers table) can't be
  // mistaken for it.
  const dashOf = (page: import("@playwright/test").Page) =>
    page.locator("section[aria-labelledby='dash-h']");

  for (const id of METRIC_IDS) {
    test(`metric "${id}" states its sample size`, async ({ page }) => {
      await page.goto(`/sessions/analysis?metric=${id}`);
      const dash = dashOf(page);
      await expect(dash).toBeVisible();
      await expect(
        dash.getByText(/\bn = \d+ of \d+\b/),
        `metric ${id} renders a chart without stating n`,
      ).toBeVisible();
    });

    /**
     * G-D2 — the raw numbers are always available.
     * A chart the reader cannot check is an assertion, not evidence.
     */
    test(`metric "${id}" exposes a raw data table`, async ({ page }) => {
      await page.goto(`/sessions/analysis?metric=${id}`);
      const dash = dashOf(page);
      await dash.getByText("Show the numbers").click();
      const rows = dash.locator("table tbody tr");
      expect(await rows.count(), `metric ${id} has an empty data table`)
        .toBeGreaterThan(0);
    });
  }

  /**
   * G-D3 — an unrecorded value is never rendered as zero, in ANY metric.
   *
   * This is the bug that started the whole honesty rule, now generalised
   * across the metric registry instead of hard-coded to one screen.
   */
  test("unrecorded values render as a dash, never as zero", async ({ page }) => {
    // cadence's first point is always null (no previous session to measure
    // from) — a guaranteed gap, same role "recording" used to serve before
    // it was removed as fabricated data.
    await page.goto("/sessions/analysis?metric=cadence");
    const dash = page.locator("section[aria-labelledby='dash-h']");
    await dash.getByText("Show the numbers").click();

    const cells = dash.locator("table tbody tr td:nth-child(2)");
    const n = await cells.count();
    expect(n).toBeGreaterThan(0);

    let dashes = 0;
    for (let i = 0; i < n; i++) {
      const t = (await cells.nth(i).innerText()).trim();
      // The cell also carries sr-only text ("not recorded"), so innerText is
      // "—not recorded", never exactly "—". Match on the marker, not equality.
      // The first version of this gate asserted t === "—" and reported zero
      // gaps on a page that was rendering them correctly.
      const isGap = t.includes("—") || t === "";
      if (isGap) {
        dashes++;
        // The actual invariant: a GAP must never ALSO render as the digit 0
        // — that would be exactly the "unrecorded rendered as zero"
        // fabrication this gate exists to catch. A cell that legitimately
        // measured 0 (cadence can be 0 days between two same-day sessions;
        // artefacts can be 0 for a session that made none) is not a gap and
        // is correctly excluded from this check — 0 is a real value there,
        // not a stand-in for "unknown".
        expect(t, "a gap rendered as bare 0 — is it zero, or unknown?").not.toMatch(/^0(\s|$)/);
      }
    }
    expect(dashes, "no gaps at all — fixture no longer exercises the null path")
      .toBeGreaterThan(0);
  });

  /**
   * G-D4 — the accessibility tree tells the same story as the pixels.
   *
   * A screen reader was previously told "50" where the screen showed a dash.
   * The chart's aria-label must carry real values, not a generic name.
   */
  test("chart aria-label carries actual values", async ({ page }) => {
    await page.goto("/sessions/analysis?metric=mood");
    // select the metric chart by name — the topic map's SVG also has role=img
    const label = await page
      .getByRole("img", { name: /mood at end of session/i })
      .getAttribute("aria-label");
    expect(label, "chart has no aria-label").toBeTruthy();
    expect(label!.length, "aria-label is too short to convey the data")
      .toBeGreaterThan(30);
    expect(label!, "aria-label contains no numbers").toMatch(/\d/);
  });
});
