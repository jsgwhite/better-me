// Which OpenCode model should do this task? Pure functions, no I/O.
// Tests: node --test .claude/factory/opencode/router.test.mjs
// How it works, in words: docs/FACTORY.md, "OpenCode worker".

/** Task types, in match order. An explicit `type:x` label always wins. */
export const TYPES = ["docs", "tests", "ui", "data", "logic"];

const TYPE_HINTS = [
  ["docs", /^(docs?|decision record)\b|\bdocs only\b|\bno code changes\b/i],
  ["tests", /\b(flaky|unit tests? for|test coverage)\b/i],
  ["data", /\b(schema|migration|SCHEMA_VERSION|sqlite-store|store method)\b/i],
  ["ui", /\b(page|panel|nav|button|layout|restyle|style|calendar|chart|table|badge|form|card|tab)s?\b/i],
];

export function taskType(issue) {
  const label = issue.labels.find((l) => l.startsWith("type:"))?.slice(5);
  if (TYPES.includes(label)) return label;
  // Title first: bodies mention everything ("Out of scope: schema changes").
  for (const text of [issue.title, issue.body.split(/^## Out of scope/im)[0]]) {
    // Most issues ask for tests along the way, so only the title can make it a tests task.
    for (const [type, re] of TYPE_HINTS) if (re.test(text) && !(type === "tests" && text !== issue.title)) return type;
  }
  return "logic";
}

/** Dollars a bad attempt costs: another agent's run plus Jason's time. */
export const REWORK_COST = 1;
/** How many results the benchmark counts for, before real work outweighs it. */
const PRIOR_WEIGHT = 3;
/** A benched model gets another chance after this long. */
export const BENCH_DAYS = 30;
/** What an outcome says about the model. `infra` (weekly cap, network) says nothing. */
export const VALUE = { success: 1, rework: 0.5, failure: 0 };

const counted = (rows) => rows.filter((r) => r.outcome in VALUE);

/** Benched on a type after 2 failures in its last 3 results, or 3 imperfect ones in a row. */
export function isBenched(ledger, model, type, now = Date.now()) {
  const last = counted(ledger)
    .filter((r) => r.model === model && r.type === type)
    .sort((a, b) => a.ts - b.ts)
    .slice(-3);
  if (!last.length || now - last.at(-1).ts > BENCH_DAYS * 86_400_000) return false;
  const failures = last.filter((r) => r.outcome === "failure").length;
  return failures >= 2 || (last.length === 3 && last.every((r) => r.outcome !== "success"));
}

/** Chance this model gets the task right, from benchmark, ratings and real results. */
export function chanceOfSuccess(m, type, ledger, reviews) {
  // The benchmark is six small puzzles, so even 100% is only weak evidence.
  let sum = PRIOR_WEIGHT * (0.3 + 0.35 * (m.score ?? 0.5));
  let weight = PRIOR_WEIGHT;
  for (const r of reviews) {
    // Ratings this worker posted are already in the ledger: don't count them twice.
    if (r.model_key !== m.key || r.tags.includes("factory")) continue;
    if (!r.tags.includes("edit") && !r.tags.includes(type)) continue;
    sum += (r.rating - 1) / 4;
    weight += 1;
  }
  for (const r of counted(ledger)) {
    if (r.model !== m.key) continue;
    const w = r.type === type ? 2 : 0.5;
    sum += w * VALUE[r.outcome];
    weight += w;
  }
  return sum / weight;
}

/** Dollars one attempt costs: the average of real runs, else a typical run at list price. */
export function costPerAttempt(m, ledger) {
  const seen = ledger.filter((r) => r.model === m.key && r.cost > 0 && r.outcome !== "infra");
  if (seen.length) return seen.reduce((s, r) => s + r.cost, 0) / seen.length;
  const { cost_input: i, cost_output: o } = m;
  return (80_000 * i + 1_500_000 * i * 0.1 + 20_000 * o) / 1e6;
}

/**
 * Rank the usable models for a task type, cheapest expected total first:
 *   attempt cost + (chance of a bad result x REWORK_COST)
 * so a cheap model that keeps failing loses to a dearer one that doesn't.
 */
export function rankModels({ models, reviews, ledger, type, now = Date.now() }) {
  const newest = Math.max(0, ...models.map((m) => m.last_seen));
  return models
    .filter((m) => m.last_seen === newest) // still offered by OpenCode
    .filter((m) => m.status === "ok" && m.cost_input !== null && m.cost_output !== null)
    // Some evidence first: a benchmark, a rating or a real result.
    .filter((m) => m.score !== null || m.avg_rating !== null || ledger.some((r) => r.model === m.key))
    .filter((m) => !isBenched(ledger, m.key, type, now))
    .map((m) => {
      const chance = chanceOfSuccess(m, type, ledger, reviews);
      const cost = costPerAttempt(m, ledger);
      return { model: m.key, chance, cost, expected: cost + (1 - chance) * REWORK_COST };
    })
    .sort((a, b) => a.expected - b.expected);
}

/** Files an OpenCode run may never change: hand the task to Claude instead. */
const OFF_LIMITS = [
  /^\.(github|claude)\//,
  /(^|\/)(CLAUDE|AGENTS)\.md$/,
  /^docs\/FACTORY\.md$/,
  /(^|\/)package(-lock)?\.json$/,
  /check-honesty\.mjs$/,
  /store\/schema\.ts$/,
  // Crisis support, the disclaimer and the talk sessions that carry them.
  /(crisis|safety|disclaimer|counsellor|live-session|session-turn|session-openers|sessions\/live|voice-journal|entity-helper|\/rail\.tsx)/i,
  /(^|\/)\.env/,
];
export const offLimits = (files) => files.filter((f) => OFF_LIMITS.some((re) => re.test(f)));

/** Text that means OpenCode itself stopped us, so the model is not to blame. */
export const isInfra = (text) =>
  /usage limit|weekly limit|quota|rate.?limit|insufficient (credit|balance)|\b429\b|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|unauthorized/i.test(text);
