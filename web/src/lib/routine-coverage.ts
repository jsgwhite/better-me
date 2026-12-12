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
 * "covered" (we can't honestly claim it was) and is never picked as the routine
 * for now either: the app says plainly that it can't tell (`isTrackable`).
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
 * False when no step of this routine saves anything (only sit / talk steps, or
 * no steps), so whether it happened today can't be read from the data.
 */
export function isTrackable(routine: Routine, steps: RoutineStep[]): boolean {
  return steps.some((s) => s.routineId === routine.id && contributes(s));
}

/** The part of the day a clock time falls in. */
export type DayPart = "morning" | "afternoon" | "evening";

const MORNING_FROM = 4 * 60; // 04:00
const MORNING_TO = 12 * 60; // up to 11:59
const EVENING_FROM = 17 * 60; // 17:00, through midnight, up to 03:59

function minutesOf(now: Date): number {
  return now.getHours() * 60 + now.getMinutes();
}

/** morning 04:00–11:59, afternoon 12:00–16:59, evening 17:00–03:59. */
export function dayPartAt(now: Date): DayPart {
  const m = minutesOf(now);
  if (m >= MORNING_FROM && m < MORNING_TO) return "morning";
  if (m >= MORNING_TO && m < EVENING_FROM) return "afternoon";
  return "evening";
}

/** Minutes between two clock times, the short way round midnight. */
function clockDistance(a: number, b: number): number {
  const d = Math.abs(a - b);
  return Math.min(d, 24 * 60 - d);
}

function plannedMinutes(r: Routine): number | null {
  if (!r.timeOfDay) return null;
  const [h, m] = r.timeOfDay.split(":").map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
}

export type RoutineForNow =
  /** a routine fits now: one for this part of the day, or an anytime one */
  | { kind: "routine"; routine: Routine; part: DayPart }
  /** there are no routines that today's data could show at all */
  | { kind: "no-routines"; part: DayPart }
  /** every routine today's data can show is covered */
  | { kind: "all-covered"; part: DayPart }
  /** some are not covered, but none of them is for this part of the day */
  | { kind: "none-fits"; part: DayPart };

/**
 * The routine that fits right now — the one Home and the Habits strip point at.
 *
 * Only routines not covered today and whose part contains `now` (morning
 * 04:00–11:59, evening 17:00–03:59) are candidates; among those the nearest
 * planned time wins (routines without one come after), then the given order.
 * If no morning/evening routine fits, the first uncovered "other" (anytime)
 * routine is used. A morning routine is never returned in the evening.
 * Routines that can't be seen in the data are never picked (see isTrackable).
 *
 * `now` is passed in, never read here, so the boundaries are testable.
 */
export function routineForNow(
  routines: Routine[],
  steps: RoutineStep[],
  ctx: CoverageContext,
  now: Date,
): RoutineForNow {
  const part = dayPartAt(now);
  const trackable = routines.filter((r) => isTrackable(r, steps));
  if (trackable.length === 0) return { kind: "no-routines", part };
  const open = trackable.filter((r) => !coversToday(r, steps, ctx));
  if (open.length === 0) return { kind: "all-covered", part };

  const nowMin = minutesOf(now);
  // nearest planned time first (routines without one after), then given order
  const best = (want: Routine["part"]): Routine | undefined =>
    open
      .map((r, i) => ({ r, i, t: plannedMinutes(r) }))
      .filter(({ r }) => r.part === want)
      .sort((a, b) => {
        if (a.t == null && b.t == null) return a.i - b.i;
        if (a.t == null) return 1;
        if (b.t == null) return -1;
        return clockDistance(a.t, nowMin) - clockDistance(b.t, nowMin) || a.i - b.i;
      })[0]?.r;

  const fits = (part !== "afternoon" ? best(part) : undefined) ?? best("other");
  if (fits) return { kind: "routine", routine: fits, part };
  return { kind: "none-fits", part };
}
