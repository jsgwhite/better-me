import test from "node:test";
import assert from "node:assert/strict";
import { taskType, isBenched, rankModels, offLimits, isInfra, chanceOfSuccess } from "./router.mjs";

const NOW = 1_800_000_000_000;
const DAY = 86_400_000;
const issue = (title, body = "", labels = []) => ({ title, body, labels });
const row = (model, outcome, daysAgo = 1, type = "ui") => ({ model, outcome, type, ts: NOW - daysAgo * DAY, cost: 0.05 });
const model = (key, x = {}) => ({ key, last_seen: 5, status: "ok", score: 1, avg_rating: null, cost_input: 0.15, cost_output: 0.6, ...x });
const rank = (models, ledger = [], reviews = []) =>
  rankModels({ models, ledger, reviews, type: "ui", now: NOW }).map((r) => r.model);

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

test("equal quality: cheaper wins", () => {
  assert.deepEqual(rank([model("dear", { cost_input: 3, cost_output: 15 }), model("cheap")]), ["cheap", "dear"]);
});

test("a cheap model with poor results loses to a dearer one with good results", () => {
  const l = [row("cheap", "failure", 9), row("cheap", "rework", 8), row("cheap", "success", 7), row("dear", "success", 6), row("dear", "success", 5)];
  assert.equal(rank([model("cheap"), model("dear", { cost_input: 1, cost_output: 3 })], l)[0], "dear");
});

test("leaves out benched, withdrawn, failing and never-tested models", () => {
  const l = [row("benched", "failure", 2), row("benched", "failure", 1)];
  const ms = [model("ok"), model("benched"), model("gone", { last_seen: 1 }), model("down", { status: "error" }), model("untested", { score: null })];
  assert.deepEqual(rank(ms, l), ["ok"]);
});

test("a rating this worker posted is not counted twice", () => {
  const m = model("a");
  const posted = { model_key: "a", rating: 1, tags: ["edit", "factory"] };
  assert.equal(chanceOfSuccess(m, "ui", [], [posted]), chanceOfSuccess(m, "ui", [], []));
});

test("off-limits files", () => {
  assert.deepEqual(
    offLimits(["web/src/app/page.tsx", ".github/workflows/gates.yml", "web/package.json", "web/src/lib/counsellor-turn.ts"]),
    [".github/workflows/gates.yml", "web/package.json", "web/src/lib/counsellor-turn.ts"],
  );
});
