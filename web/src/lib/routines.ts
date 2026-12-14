/**
 * Check-ins / routines — the domain types.
 *
 * A routine is an ASPIRATION for the day: a proposed, ordered set of steps the
 * person can work through. It is never a rule. Every step a routine bundles
 * (track, sit, talk, the daily reading) is also runnable on its own at any
 * time, and whether a step is "done" is read from the day's real data — not
 * from any completion record, because there deliberately is none.
 */

export type RoutinePart = "morning" | "evening" | "other";

/** A routine's planned time: 24-hour 'HH:MM'. Roughly when, never an alarm. */
export const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * What a step does when the runner reaches it:
 *  - intention / question / lookback — free text, saved to step_responses.
 *    lookback additionally shows the day's intention back.
 *  - measure — QuickLog (all habits, or one when metricId is set) → entries.
 *  - piem — the four-area 1-10 daily reading → piem_ratings.
 *  - sit — the meditation player; ephemeral, like /flow.
 *  - talk — the session loop; ephemeral, like /flow.
 */
export type StepKind =
  | "intention"
  | "question"
  | "lookback"
  | "measure"
  | "piem"
  | "sit"
  | "talk";

/** The three kinds that write their own free-text answer. */
export const TEXT_STEP_KINDS: readonly StepKind[] = [
  "intention",
  "question",
  "lookback",
];

export function isTextStep(kind: StepKind): boolean {
  return TEXT_STEP_KINDS.includes(kind);
}

export interface Routine {
  id: string;
  name: string;
  part: RoutinePart;
  /** 'HH:MM' — a plan for roughly when, never an alarm. */
  timeOfDay?: string;
  /**
   * The cue this routine follows — habit stacking's "after…", e.g. "after
   * the pharmacy visit". Something that already happens every day is a better
   * trigger than a clock time, and it still never schedules or reminds.
   * Stored without the "After" prefix; shown as "After <anchor>".
   */
  anchor?: string;
  remind: boolean;
}

export interface RoutineStep {
  id: string;
  routineId: string;
  kind: StepKind;
  /** 'measure' only; null/undefined means "log the rest" (the whole QuickLog). */
  metricId?: string | null;
  prompt?: string;
}

export interface StepResponse {
  stepId: string;
  observedOn: string;
  text: string;
}

/** "After the pharmacy visit" — the one place the anchor is phrased for display. */
export function anchorLine(anchor: string | undefined): string | null {
  const a = anchor?.trim().replace(/^after\s+/i, "");
  return a ? `After ${a}` : null;
}

/** "planned for about 21:30": roughly when, never "due" or "at". */
export function plannedLine(timeOfDay: string | undefined): string | null {
  return timeOfDay && HHMM.test(timeOfDay) ? `planned for about ${timeOfDay}` : null;
}

/**
 * The plain sentence for routines whose steps save nothing (sit / talk only),
 * so the app can't tell whether they happened today. Null when there are none.
 */
export function untrackedLine(
  names: string[],
  when: "today" | "tonight" = "today",
): string | null {
  if (names.length === 0) return null;
  const list =
    names.length === 1
      ? `“${names[0]}” has`
      : `${names.slice(0, -1).map((n) => `“${n}”`).join(", ")} and “${names[names.length - 1]}” have`;
  return `${list} only meditate or talk steps, which save nothing, so the app can't tell whether ${names.length === 1 ? "it was" : "they were"} run ${when}.`;
}
