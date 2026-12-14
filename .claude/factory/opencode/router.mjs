// Which OpenCode model should do this task? Plain functions, no I/O.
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

/**
 * Models that write code, first choice first. All cheap: the tag is for easier tasks.
 * Keep them different from the reviewer's models in review.sh.
 */
export const CODERS = ["opencode-go/qwen3.8-flash", "opencode-go/glm-5.3-flash", "opencode-go/mimo-v2.6-flash"];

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

/** The first coder that has not been going wrong on this kind of task. */
export const pickCoder = (results, type, now = Date.now()) => CODERS.find((m) => !isBenched(results, m, type, now));

/** The reviewer's models, read out of review.sh so the two can't drift apart. */
export const reviewers = (reviewSh) => [...reviewSh.matchAll(/:-(opencode[\w-]*\/[\w.-]+)\}/g)].map((m) => m[1]);

/**
 * Results live in GitHub comments, as a hidden line. The last one for an id wins.
 * The repo is public, so only the owner's comments count.
 */
const MARK = "<!-- opencode-result ";
export const resultTag = (row) => `${MARK}${JSON.stringify(row).replaceAll("--", "\\u002d\\u002d")} -->`;
export function readResults(comments, owner) {
  const byId = new Map();
  for (const c of comments) {
    if (c.user.login !== owner) continue;
    const at = c.body.lastIndexOf(MARK);
    if (at < 0) continue;
    try {
      const r = JSON.parse(c.body.slice(at + MARK.length, c.body.indexOf(" -->", at)));
      byId.set(r.id, r);
    } catch { /* edited by hand: ignore it */ }
  }
  return [...byId.values()];
}

/** Slots the open factory PRs use: 1 each, or half for one OpenCode wrote. */
export const slotsUsed = (pulls) => pulls
  .filter((p) => /^claude\/\d+-/.test(p.head.ref))
  .reduce((n, p) => n + (/^OpenCode coder: /m.test(p.body ?? "") ? 0.5 : 1), 0);

/**
 * Issues this one waits for, from lines like "Depends on #89" or "Blocked until
 * #110 merges". null means it says it waits but names no issue, so it can't be
 * checked. A line that also says "do not block" is ignored.
 */
export function waitsFor(body) {
  let unnamed = false;
  const nums = new Set();
  for (const line of body.split(/\n|(?<=\.)\s/)) {
    if (!/depends on|blocked until|start only after|only after .*merg/i.test(line) || /do not block/i.test(line)) continue;
    const found = [...line.matchAll(/#(\d+)/g)].map((m) => Number(m[1]));
    if (found.length) found.forEach((n) => nums.add(n)); else unnamed = true;
  }
  return unnamed && !nums.size ? null : [...nums];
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
