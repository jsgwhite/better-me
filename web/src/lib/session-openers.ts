/**
 * Session opening — the bridge from prior material and the opener bank
 * (docs/PLAN-SESSION-WORKFLOW.md phase 2).
 *
 * Two honest rules from the research doc (§2):
 *  - A first session has NO bridge. Do not fabricate continuity — orientation
 *    copy stands in its place.
 *  - The bridge is an invitation, not a verdict: it names one recurring topic,
 *    states its n of N, and never implies that recurrence means better or worse.
 *
 * Openers are a FIXED bank for now. Model-generated openers wait until there is
 * a real longitudinal profile to generate them from (phase 5) — a fixed list
 * is cheap, testable, and cannot invent a history.
 *
 * Pure module.
 */

import type { TopicAnalysis } from "./topic-analysis";

/** The fixed opener bank. `pickOpeners` returns a deterministic slice. */
export const OPENER_BANK: readonly string[] = [
  "What has been taking up the most space in your mind lately?",
  "What would be useful to notice today?",
  "What has happened since last time that still feels unfinished?",
  "What do you keep coming back to without quite meaning to?",
  "What is one thing that felt heavier than it needed to this week?",
  "Where would you like to start?",
] as const;

export function pickOpeners(count = 3): string[] {
  const n = Math.max(0, Math.min(count, OPENER_BANK.length));
  return OPENER_BANK.slice(0, n);
}

/**
 * Something the person explicitly chose to carry into a session from elsewhere
 * (the full-flow's step 1). Unlike a `Bridge` it asserts no session history —
 * `source` names where it came from ("you wrote it", "kept coming up"), and it
 * is rendered as a plain line, never as fabricated continuity.
 */
export interface CarriedNote {
  label: string;
  source: string;
}

export interface Bridge {
  /** the recurring topic, in the person's own words */
  topicLabel: string;
  /** sessions it appeared in */
  sessionCount: number;
  /** total analysed sessions — the honest denominator */
  sessionsTotal: number;
  /** which session ordinals, for a "first raised in S2" link */
  sessionOrdinals: number[];
  /** the invitation sentence, ready to render */
  invitation: string;
}

/**
 * Build the opening bridge from cross-session analysis, or `null` when there
 * is nothing that has recurred (a topic in a single session is not "last
 * time"). Uses the single most-recurring topic; ties break toward the earlier
 * first-seen.
 */
export function bridgeFromHistory(analysis: TopicAnalysis): Bridge | null {
  const recurring = analysis.topics
    .filter((t) => t.sessionCount >= 2)
    .sort(
      (a, b) =>
        b.sessionCount - a.sessionCount ||
        b.totalMentions - a.totalMentions ||
        a.firstSeenOrdinal - b.firstSeenOrdinal,
    );
  const top = recurring[0];
  if (!top) return null;

  return {
    topicLabel: top.label,
    sessionCount: top.sessionCount,
    sessionsTotal: analysis.sessionsTotal,
    sessionOrdinals: [...top.sessionOrdinals],
    invitation:
      `Last time, “${top.label}” kept coming up — in ${top.sessionCount} of ` +
      `${analysis.sessionsTotal} sessions so far. Has anything shifted on that, ` +
      `or is today something else?`,
  };
}

/**
 * Orientation shown instead of a bridge when there is no history. Kept as data
 * so a gate can assert the essentials are present.
 */
export const FIRST_SESSION_ORIENTATION: readonly string[] = [
  "This is a private space to think out loud. It is not therapy and cannot help in a crisis.",
  "What you say is transcribed on this device. Nothing is saved beyond this page yet.",
  "You lead. It will reflect one thing back, then hand the turn to you. You can stop any time.",
] as const;
