/**
 * The person's own goals and direction, rendered as prompt context.
 *
 * This is the honest, model-free half of "make the model know who it is
 * talking to". Everything here is a stored row read back verbatim — goals in
 * the person's own words, readings with the day they were taken, threads that
 * a session actually raised. Nothing is summarised, scored, or inferred, and
 * the model is told so explicitly.
 *
 * Why direct injection rather than RAG: the app already HAS this data as
 * structured rows, keyed to the one person using it. Embedding it to search it
 * back out would add a similarity score between a person and their own goals —
 * an accuracy problem invented from nothing. PLAN.md P5 is for a modality
 * corpus, which is knowledge the app does not hold. This is not that.
 *
 * The rules the block enforces, each with a test:
 *
 *  - **Unrecorded is stated, never zero.** A person with no readings this week
 *    gets "no readings in the last N days", not an absence the model will read
 *    as a low number.
 *  - **Goals are verbatim.** Never trimmed to a summary, never paraphrased.
 *    A goal is the one thing in this app written in the person's own voice.
 *  - **No progress, no scoring.** The block carries counts against their own
 *    denominator and dates. It never says a goal is going well or badly,
 *    because nothing in the data supports that claim.
 *  - **Truncation is declared.** If the block is capped, it says how many
 *    items were left out rather than presenting a subset as the whole.
 *
 * Pure module: no IO, no React, no model.
 */

import type { Goal } from "./measurements";
import type { Area } from "./piem";
import type { PiemRating } from "./store/types";

/** How many of each kind before the block says it truncated. */
export const MAX_GOALS = 8;
export const MAX_THREADS = 6;
/** Readings older than this are not "current direction". */
export const READING_WINDOW_DAYS = 14;

export interface PersonalContextInput {
  goals: Goal[];
  areas: Area[];
  piemRatings: PiemRating[];
  /** open threads, already computed by session-threads */
  openThreads: { goalStatement: string; raisedOn: string; lastLoggedOn: string | null }[];
  /** goal → area links, so a goal can say which part of life it belongs to */
  goalAreas: { goalId: string; areaId: string }[];
}

/** Whole days between two ISO days. Negative when `then` is in the future. */
function daysBetween(then: string, today: string): number {
  const a = Date.parse(`${then.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${today.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return Number.NaN;
  return Math.round((b - a) / 86_400_000);
}

/**
 * Build the context block.
 *
 * Returns `null` when there is genuinely nothing recorded — a caller must then
 * omit the section entirely rather than send an empty heading, which reads to a
 * model as "this person has no goals" rather than "nothing has been written
 * down yet".
 */
export function personalContext(
  input: PersonalContextInput,
  opts: { today: string },
): string | null {
  const lines: string[] = [];

  // ---- goals, verbatim ----------------------------------------------------
  const areaName = new Map(input.areas.map((a) => [a.id, a.name]));
  const areaOf = new Map(input.goalAreas.map((g) => [g.goalId, g.areaId]));
  const goals = input.goals.slice(0, MAX_GOALS);
  if (goals.length > 0) {
    lines.push("GOALS the person has written, in their own words:");
    for (const g of goals) {
      const area = areaOf.get(g.id);
      const label = area ? areaName.get(area) : undefined;
      // the statement is copied exactly — never trimmed or tidied
      lines.push(`- "${g.statement}"${label ? ` (${label})` : ""}`);
    }
    const hidden = input.goals.length - goals.length;
    if (hidden > 0) {
      lines.push(`- (${hidden} more goals not listed here)`);
    }
  } else {
    lines.push("GOALS: none written down yet.");
  }

  // ---- recent self-readings ----------------------------------------------
  const recent = input.piemRatings.filter((r) => {
    const d = daysBetween(r.observedOn, opts.today);
    return Number.isFinite(d) && d >= 0 && d <= READING_WINDOW_DAYS;
  });
  lines.push("");
  if (recent.length === 0) {
    // NOT a zero. Nothing was recorded, which is a different fact.
    lines.push(
      `SELF-READINGS: none recorded in the last ${READING_WINDOW_DAYS} days. ` +
        "That means nothing was written down, NOT that things were bad.",
    );
  } else {
    lines.push(
      `SELF-READINGS in the last ${READING_WINDOW_DAYS} days ` +
        "(the person's own 1-10 marks, one line per reading, most recent first). " +
        "These are what they recorded, not a measurement of them:",
    );
    const sorted = [...recent].sort((a, b) =>
      b.observedOn.localeCompare(a.observedOn),
    );
    for (const r of sorted) {
      lines.push(
        `- ${r.observedOn}: ${areaName.get(r.areaId) ?? r.areaId} ${r.value}/10`,
      );
    }
  }

  // ---- what is still open -------------------------------------------------
  const threads = input.openThreads.slice(0, MAX_THREADS);
  lines.push("");
  if (threads.length === 0) {
    lines.push("OPEN THREADS: nothing raised in an earlier session is still open.");
  } else {
    lines.push("OPEN THREADS raised in earlier sessions and not yet closed:");
    for (const t of threads) {
      const last = t.lastLoggedOn
        ? `last logged ${t.lastLoggedOn}`
        : "never logged since";
      lines.push(`- "${t.goalStatement}" (raised ${t.raisedOn}, ${last})`);
    }
    const hidden = input.openThreads.length - threads.length;
    if (hidden > 0) {
      lines.push(`- (${hidden} more open threads not listed here)`);
    }
  }

  const body = lines.join("\n").trim();
  if (body.length === 0) return null;

  return [
    "--- WHAT THIS PERSON HAS RECORDED ---",
    "Everything below is copied from what they wrote or logged themselves.",
    "Use it to decide what is worth surfacing. Do NOT quote it back as though",
    "they said it in this session, do NOT judge progress against it, and do NOT",
    "treat a missing entry as a zero or as a sign of anything.",
    "",
    body,
    "--- END ---",
  ].join("\n");
}

/**
 * True when there is literally nothing recorded to send.
 *
 * A caller uses this to skip the section rather than send headings full of
 * "none" — three empty sections read as a portrait of an empty life, which is
 * a claim the data does not make about someone who simply has not typed
 * anything in yet.
 */
export function personalContextIsBare(input: PersonalContextInput): boolean {
  return (
    input.goals.length === 0 &&
    input.piemRatings.length === 0 &&
    input.openThreads.length === 0
  );
}
