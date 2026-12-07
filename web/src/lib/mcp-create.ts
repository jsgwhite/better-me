/**
 * Pure input checks for the MCP "create" tools: create_habit, create_routine,
 * add_todo. No store, no SDK, so they are unit-testable on their own.
 *
 * Every failure is a sentence the MODEL reads and acts on (see docs/MCP.md,
 * "Two kinds of error"): say what was wrong and what is valid.
 */
import type { Evaluation, Metric, ValueKind } from "./measurements";
import type { Routine, RoutinePart, RoutineStep, StepKind } from "./routines";
import { resolveHabit } from "./log-entry";

export type Checked<T> = { ok: true; value: T } | { ok: false; message: string };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const clean = (s: string | null | undefined) => {
  const t = (s ?? "").trim();
  return t.length ? t : undefined;
};

// ---- habits (measures) ------------------------------------------------------

export interface HabitRaw {
  name: string;
  valueKind: ValueKind;
  evaluation?: Evaluation;
  unit?: string;
  target?: number;
  bandLow?: number;
  bandHigh?: number;
}

export function checkHabit(raw: HabitRaw, existing: Metric[]): Checked<Omit<Metric, "id">> {
  const name = clean(raw.name);
  if (!name) return { ok: false, message: "Give the habit a name." };
  if (name.length > 120) return { ok: false, message: "Keep the habit name under 120 characters." };
  const clash = existing.find((m) => norm(m.name) === norm(name));
  if (clash) {
    return {
      ok: false,
      message: `A habit called "${clash.name}" already exists. Use log_entry to record it, or pick a different name.`,
    };
  }

  const kind = raw.valueKind;
  // No aim unless the person states one: a target the person never set is a
  // fabricated verdict.
  const evaluation: Evaluation = raw.evaluation ?? "none";
  if (kind === "rating" && evaluation !== "none") {
    return { ok: false, message: "A rating (0-10) has no pass/fail: use evaluation 'none'." };
  }
  if (kind === "bool" && evaluation === "within_band") {
    return { ok: false, message: "A yes/no habit can't have a band: use 'at_least' (aim for yes) or 'none' (just record it)." };
  }

  const finite = (n: number | undefined) => n === undefined || Number.isFinite(n);
  if (![raw.target, raw.bandLow, raw.bandHigh].every(finite)) {
    return { ok: false, message: "Targets and bands must be numbers." };
  }

  const out: Omit<Metric, "id"> = { name, valueKind: kind, evaluation };
  const unit = clean(raw.unit);
  if (unit && kind !== "bool") out.unit = unit;

  if (evaluation === "at_least" || evaluation === "at_most") {
    // Yes/no "aim for yes" is stored as at_least 1, same as the web form.
    const target = kind === "bool" ? 1 : raw.target;
    if (target === undefined) {
      return { ok: false, message: `evaluation '${evaluation}' needs a target number${unit ? ` in ${unit}` : ""}.` };
    }
    if (target < 0) return { ok: false, message: "The target can't be negative." };
    out.target = target;
  }
  if (evaluation === "within_band") {
    const { bandLow: lo, bandHigh: hi } = raw;
    if (lo === undefined || hi === undefined) {
      return { ok: false, message: "evaluation 'within_band' needs both bandLow and bandHigh." };
    }
    if (lo > hi) return { ok: false, message: "bandLow must be less than or equal to bandHigh." };
    out.bandLow = lo;
    out.bandHigh = hi;
  }
  return { ok: true, value: out };
}

// ---- routines ---------------------------------------------------------------

export interface StepRaw {
  kind: StepKind;
  prompt?: string;
  /** 'measure' only: a habit name. Omitted = log all habits (the QuickLog). */
  habit?: string;
}

export interface RoutineRaw {
  name: string;
  part?: RoutinePart;
  timeOfDay?: string;
  anchor?: string;
  steps: StepRaw[];
}

export interface RoutinePlan {
  routine: Omit<Routine, "id">;
  steps: Omit<RoutineStep, "id" | "routineId">[];
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export function checkRoutine(
  raw: RoutineRaw,
  known: { routines: Pick<Routine, "name">[]; metrics: Metric[] },
): Checked<RoutinePlan> {
  const name = clean(raw.name);
  if (!name) return { ok: false, message: "Give the routine a name." };
  if (name.length > 200) return { ok: false, message: "Keep the routine name under 200 characters." };
  const clash = known.routines.find((r) => norm(r.name) === norm(name));
  if (clash) return { ok: false, message: `A routine called "${clash.name}" already exists. Pick a different name.` };

  const timeOfDay = clean(raw.timeOfDay);
  if (timeOfDay && !HHMM.test(timeOfDay)) {
    return { ok: false, message: "timeOfDay must be 24-hour HH:MM, e.g. '07:30'." };
  }
  if (!raw.steps.length) return { ok: false, message: "A routine needs at least one step." };
  if (raw.steps.length > 20) return { ok: false, message: "Keep a routine to 20 steps or fewer." };

  const steps: RoutinePlan["steps"] = [];
  for (const [i, s] of raw.steps.entries()) {
    const step: RoutinePlan["steps"][number] = { kind: s.kind };
    const prompt = clean(s.prompt);
    if (prompt) step.prompt = prompt;
    if (s.kind === "measure") {
      const habit = clean(s.habit);
      if (habit) {
        const r = resolveHabit(known.metrics, habit);
        if (!r.ok) {
          const list = r.candidates.join(", ") || "(none yet)";
          return {
            ok: false,
            message:
              `Step ${i + 1}: ` +
              (r.reason === "ambiguous"
                ? `"${habit}" matches more than one habit: ${list}.`
                : `no habit called "${habit}". The person's habits are: ${list}. Create it first with create_habit, or omit 'habit' to log all habits.`),
          };
        }
        step.metricId = r.metric.id;
      } else {
        step.metricId = null;
      }
    } else if (clean(s.habit)) {
      return { ok: false, message: `Step ${i + 1}: 'habit' only applies to 'measure' steps.` };
    }
    steps.push(step);
  }

  const routine: Omit<Routine, "id"> = {
    name,
    part: raw.part ?? "other",
    remind: false,
  };
  if (timeOfDay) routine.timeOfDay = timeOfDay;
  const anchor = clean(raw.anchor)?.replace(/^after\s+/i, "");
  if (anchor) routine.anchor = anchor;
  return { ok: true, value: { routine, steps } };
}

// ---- todos ------------------------------------------------------------------

/** Match a goal by its statement: exact, then unique contains. */
export function resolveGoal(
  goals: { id: string; statement: string }[],
  query: string,
): Checked<string> {
  const q = norm(query);
  const all = goals.map((g) => g.statement);
  const exact = goals.filter((g) => norm(g.statement) === q);
  const hits = exact.length ? exact : goals.filter((g) => norm(g.statement).includes(q));
  if (hits.length === 1) return { ok: true, value: hits[0].id };
  const list = (hits.length ? hits.map((g) => g.statement) : all).join(" | ") || "(none yet)";
  return {
    ok: false,
    message: hits.length
      ? `"${query}" matches more than one goal: ${list}. Call again with one of these.`
      : `No goal matching "${query}". The person's goals are: ${list}. Omit 'goal' for a standalone todo.`,
  };
}

/** Resolve habit names to ids, or explain which one failed. */
export function resolveHabits(metrics: Metric[], names: string[]): Checked<string[]> {
  const ids: string[] = [];
  for (const n of names) {
    const r = resolveHabit(metrics, n);
    if (!r.ok) {
      const list = r.candidates.join(", ") || "(none yet)";
      return {
        ok: false,
        message:
          r.reason === "ambiguous"
            ? `"${n}" matches more than one habit: ${list}.`
            : `No habit called "${n}". The person's habits are: ${list}.`,
      };
    }
    ids.push(r.metric.id);
  }
  return { ok: true, value: [...new Set(ids)] };
}
