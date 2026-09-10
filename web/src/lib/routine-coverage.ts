/**
 * Routine coverage — derived, never recorded.
 *
 * There is no run/completion table by design (docs/PLAN-CHECKINS.md §0). Whether
 * a routine "happened today" is read from the day's real rows: an entry logged,
 * a reading recorded, a text answer written. This is a statement of fact about
 * the data, never a schedule kept against the person, so "next to run" means
 * only "not covered today" — never "overdue".
 *
 * Steps that persist nothing (sit, talk) can't be seen in the data, so they
 * don't contribute to coverage. A routine with only such steps is never
 * "covered" (we can't honestly claim it was), which just means it always reads
 * as runnable.
 */
import type { Routine, RoutineStep, StepResponse } from "./routines";
import type { Entry } from "./measurements";
import type { PiemRating } from "./store/types";

export interface CoverageContext {
  entries: Entry[];
  piemRatings: PiemRating[];
  stepResponses: StepResponse[];
  today: string;
}

/** The kinds whose being-done-today can be read from stored rows. */
function contributes(step: RoutineStep): boolean {
  return (
    step.kind === "measure" ||
    step.kind === "piem" ||
    step.kind === "intention" ||
    step.kind === "question" ||
    step.kind === "lookback"
  );
}

function stepCoveredToday(step: RoutineStep, ctx: CoverageContext): boolean {
  const { entries, piemRatings, stepResponses, today } = ctx;
  switch (step.kind) {
    case "measure":
      // a specific metric, or (metricId null) "the whole log" — any entry today
      return entries.some(
        (e) =>
          e.observedOn === today &&
          (step.metricId == null || e.metricId === step.metricId),
      );
    case "piem":
      return piemRatings.some((r) => r.observedOn === today);
    case "intention":
    case "question":
    case "lookback":
      return stepResponses.some(
        (r) => r.stepId === step.id && r.observedOn === today,
      );
    default:
      return false; // sit / talk persist nothing
  }
}

/**
 * True when every step of this routine that CAN be seen in the data has today's
 * data. A routine with no such steps returns false (unknowable ≠ done).
 */
export function coversToday(
  routine: Routine,
  steps: RoutineStep[],
  ctx: CoverageContext,
): boolean {
  const mine = steps.filter((s) => s.routineId === routine.id && contributes(s));
  if (mine.length === 0) return false;
  return mine.every((s) => stepCoveredToday(s, ctx));
}

/**
 * The first routine (by given order) not covered today — the honest "next to
 * run". Null when there are no routines, or when every routine is covered.
 */
export function nextToRun(
  routines: Routine[],
  steps: RoutineStep[],
  ctx: CoverageContext,
): Routine | null {
  return routines.find((r) => !coversToday(r, steps, ctx)) ?? null;
}
