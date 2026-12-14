import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CODERS, taskType, isBenched, pickCoder, reviewers, resultTag, readResults, slotsUsed, waitsFor, offLimits, isInfra } from "./router.mjs";

const NOW = 1_800_000_000_000;
const DAY = 86_400_000;
const issue = (title, body = "", labels = []) => ({ title, body, labels });
const row = (model, outcome, daysAgo = 1, type = "ui") => ({ model, outcome, type, ts: NOW - daysAgo * DAY, cost: 0.05 });

test("task type: label wins, then title, then body before Out of scope", () => {
  assert.equal(taskType(issue("Restyle the page", "", ["type:docs"])), "docs");
  assert.equal(taskType(issue("Restyle the page", "", ["type:nonsense"])), "ui");
  assert.equal(taskType(issue("PIEM: decision record for editing", "Docs only")), "docs");
  assert.equal(taskType(issue("Stop saving twice", "The panel says so. Unit tests for the guard.")), "ui");
  assert.equal(taskType(issue("Round the score", "Fix it.\n## Out of scope\nschema")), "logic");
});

test("benched after 2 failures in the last 3, on that type only", () => {
  const l = [row("a", "failure", 3), row("a", "success", 2), row("a", "failure", 1)];
  assert.equal(isBenched(l, "a", "ui", NOW), true);
  assert.equal(isBenched(l, "a", "docs", NOW), false);
  assert.equal(isBenched(l.slice(0, 2), "a", "ui", NOW), false);
});

test("three imperfect results in a row bench it; a success clears it; it expires", () => {
  const l = [row("a", "rework", 3), row("a", "rework", 2), row("a", "rework", 1)];
  assert.equal(isBenched(l, "a", "ui", NOW), true);
  assert.equal(isBenched([...l, row("a", "success", 0)], "a", "ui", NOW), false);
  assert.equal(isBenched(l, "a", "ui", NOW + 40 * DAY), false);
});

test("hitting the OpenCode cap never counts against a model", () => {
  const l = [row("a", "infra"), row("a", "infra"), row("a", "infra")];
  assert.equal(isBenched(l, "a", "ui", NOW), false);
  assert.equal(isInfra("Error: weekly usage limit reached"), true);
  assert.equal(isInfra("TypeError: x is undefined"), false);
});

test("uses the first coder, or the next one if it keeps failing that kind of task", () => {
  assert.equal(pickCoder([], "ui", NOW), CODERS[0]);
  const l = [row(CODERS[0], "failure", 2), row(CODERS[0], "failure", 1)];
  assert.equal(pickCoder(l, "ui", NOW), CODERS[1]);
  assert.equal(pickCoder(l, "docs", NOW), CODERS[0]);
  const all = CODERS.flatMap((m) => [row(m, "failure", 2), row(m, "failure", 1)]);
  assert.equal(pickCoder(all, "ui", NOW), undefined);
});

test("no model both writes and reviews", () => {
  const r = reviewers(readFileSync(new URL("./review.sh", import.meta.url), "utf8"));
  assert.equal(r.length, 2);
  for (const m of r) assert.ok(!CODERS.includes(m), m);
});

test("results survive a round trip through a comment; strangers' are ignored", () => {
  const c = (login, r) => ({ user: { login }, body: `text\n\n${resultTag(r)}` });
  const a = { id: "1", outcome: "open", why: "used --> and -- in text" };
  assert.deepEqual(readResults([c("me", a)], "me"), [a]);
  assert.deepEqual(readResults([c("me", a), c("me", { ...a, outcome: "success" })], "me")[0].outcome, "success");
  assert.deepEqual(readResults([c("stranger", a)], "me"), []);
});

test("an OpenCode PR takes half a slot; PRs outside the factory take none", () => {
  const pr = (ref, body = null) => ({ head: { ref }, body });
  const oc = pr("claude/84-x", "## Decisions\n\nOpenCode coder: `a/b`\n");
  assert.equal(slotsUsed([oc, oc]), 1);
  assert.equal(slotsUsed([oc, pr("claude/85-y"), pr("claude/pin-ci")]), 1.5);
});

test("reads which issues an issue waits for", () => {
  assert.deepEqual(waitsFor("Part of X. **Depends on #89 and #92 merging first.**\n\n## Outcome"), [89, 92]);
  assert.deepEqual(waitsFor("Blocked until the decision record is accepted."), null);
  assert.deepEqual(waitsFor("Depends on the horizon work in #72 only for a filter; do not block on it."), []);
  assert.deepEqual(waitsFor("## Outcome\nNo dependencies here."), []);
});

test("off-limits files", () => {
  assert.deepEqual(
    offLimits(["web/src/app/page.tsx", ".github/workflows/gates.yml", "web/package.json", "web/src/lib/counsellor-turn.ts"]),
    [".github/workflows/gates.yml", "web/package.json", "web/src/lib/counsellor-turn.ts"],
  );
});
