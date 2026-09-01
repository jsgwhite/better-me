#!/usr/bin/env node
/**
 * G8 — the no-gamification gate.
 *
 * The product constraint (see research/2026-09-01-ai-therapy-landscape.md) is
 * that engagement mechanics are the documented cause of this sector's worst
 * outcomes. A constraint you cannot test is a constraint you will break, so
 * this runs in CI.
 *
 * Two hard lessons are baked in:
 *
 *  1. SCAN SOURCE, NOT RENDERED HTML. The first version curl'd the dev server
 *     and matched "xp" inside `segment-explorer-node.js` — Next's own devtools.
 *     Scanning built output means your gate is judging your framework.
 *
 *  2. USE WORD BOUNDARIES. Substring matching flags "experience", "explorer",
 *     "badgeless". A gate that cries wolf gets switched off.
 *
 * Usage:  node scripts/check-honesty.mjs
 * Exit:   0 clean, 1 violations found
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = new URL("../src", import.meta.url).pathname;

/** Banned as whole words. Each has a documented reason. */
const BANNED = [
  { re: /\bstreaks?\b/i, why: "streaks convert a record into a score to protect" },
  { re: /\bbadges?\b/i, why: "badges are extrinsic reward" },
  { re: /\bXP\b/, why: "points/XP gamify reflection" },
  { re: /\blevel(?:ed)? up\b/i, why: "progression mechanics" },
  { re: /\bdon'?t break\b/i, why: "loss-framed pressure" },
  { re: /\byou lost\b/i, why: "loss-framed pressure" },
  { re: /\bkeep it up\b/i, why: "compliance praise" },
  { re: /\bwell done\b/i, why: "compliance praise" },
  { re: /\bfail(?:ed|ure)\b/i, why: "a missed day is data, not failure" },
  { re: /\breward(?:s|ed)?\b/i, why: "variable reward mechanics" },
  { re: /\bpoints? earned\b/i, why: "scoring" },
];

/**
 * Lines that legitimately discuss these ideas — comments explaining WHY a
 * pattern is refused. The gate must allow the project to reason about the
 * thing it forbids, or the docs become unwriteable.
 */
const isExplanatoryComment = (line) =>
  /^\s*(\/\/|\*|\/\*)/.test(line) || /^\s*\*/.test(line);

/**
 * Negations are the point, not a violation.
 *
 * "Gaps are information, not failure" REFUSES the framing the gate exists to
 * prevent. A gate that forces you to delete the sentence explaining your own
 * principle is measuring the wrong thing — so a banned word immediately
 * preceded by "not"/"never"/"no" is allowed.
 *
 * This is deliberately narrow: it only spans the few characters before the
 * match, so "not a failure" passes while "failure" on its own still trips.
 */
const isNegated = (line, match) => {
  const before = line.slice(Math.max(0, match.index - 14), match.index);
  return /\b(not|never|no|without)\s+(a\s+|an\s+|your\s+)?$/i.test(before);
};

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (/\.(tsx?|jsx?)$/.test(name)) out.push(p);
  }
  return out;
}

let violations = 0;
for (const file of walk(ROOT)) {
  const lines = readFileSync(file, "utf8").split("\n");
  lines.forEach((line, i) => {
    if (isExplanatoryComment(line)) return;
    for (const { re, why } of BANNED) {
      const m = re.exec(line);
      if (m && !isNegated(line, m)) {
        violations++;
        console.error(
          `${relative(process.cwd(), file)}:${i + 1}  ${re.source}  — ${why}`,
        );
        console.error(`    ${line.trim()}`);
      }
    }
  });
}

if (violations) {
  console.error(`\nG8 FAILED — ${violations} gamification violation(s).`);
  process.exit(1);
}
console.log("G8 passed — no gamification language in user-facing source.");
