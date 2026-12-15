/**
 * Goals ("ongoing") and todos ("short term") — pure input checks and view
 * shaping. No React, no store.
 *
 * A todo is the existing Task. Both goals and todos may link to any number of
 * habits (zero is valid); a link is association only and carries no meaning
 * beyond "these belong together" — see schema.ts task_metrics.
 */
import type { Entry, Goal, Metric, Task } from "./measurements";

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export function isRealDay(s: string): boolean {
  if (!ISO_DAY.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export interface GoalInput {
  statement: string;
  targetDate: string | null;
  note: string | null;
  metricIds: string[];
}
export interface TodoInput {
  title: string;
  dueOn: string | null;
  goalId: string | null;
  metricIds: string[];
}

export type Checked<T> = { ok: true; value: T } | { ok: false; reason: string };

const clean = (s: string | null | undefined) => {
  const t = (s ?? "").trim();
  return t.length ? t : null;
};

function checkLinks(
  metricIds: string[],
  known: { metrics: Pick<Metric, "id">[] },
): string | null {
  const ids = new Set(known.metrics.map((m) => m.id));
  return metricIds.every((id) => ids.has(id)) ? null : "one of those habits no longer exists";
}

export function checkGoal(
  raw: { statement: string; targetDate?: string | null; note?: string | null; metricIds?: string[] },
  known: { metrics: Pick<Metric, "id">[] },
): Checked<GoalInput> {
  const statement = clean(raw.statement);
  if (!statement) return { ok: false, reason: "say what the goal is" };
  if (statement.length > 300) return { ok: false, reason: "keep the goal under 300 characters" };
  const targetDate = clean(raw.targetDate);
  if (targetDate && !isRealDay(targetDate)) return { ok: false, reason: "that is not a real date" };
  const metricIds = [...new Set(raw.metricIds ?? [])];
  const bad = checkLinks(metricIds, known);
  if (bad) return { ok: false, reason: bad };
  return { ok: true, value: { statement, targetDate, note: clean(raw.note), metricIds } };
}

export function checkTodo(
  raw: { title: string; dueOn?: string | null; goalId?: string | null; metricIds?: string[] },
  known: { metrics: Pick<Metric, "id">[]; goals: Pick<Goal, "id">[] },
): Checked<TodoInput> {
  const title = clean(raw.title);
  if (!title) return { ok: false, reason: "say what the goal is" };
  if (title.length > 300) return { ok: false, reason: "keep the goal under 300 characters" };
  const dueOn = clean(raw.dueOn);
  if (dueOn && !isRealDay(dueOn)) return { ok: false, reason: "that is not a real date" };
  const goalId = clean(raw.goalId);
  if (goalId && !known.goals.some((g) => g.id === goalId)) {
    return { ok: false, reason: "that goal no longer exists" };
  }
  const metricIds = [...new Set(raw.metricIds ?? [])];
  const bad = checkLinks(metricIds, known);
  if (bad) return { ok: false, reason: bad };
  return { ok: true, value: { title, dueOn, goalId, metricIds } };
}

/** Open todos by due date (undated last, then by title); done todos by done date, newest first. */
export function splitTodos(tasks: Task[]): { open: Task[]; done: Task[] } {
  const open = tasks
    .filter((t) => !t.doneOn)
    .sort((a, b) => {
      if (a.dueOn && b.dueOn) return a.dueOn.localeCompare(b.dueOn) || a.title.localeCompare(b.title);
      if (a.dueOn) return -1;
      if (b.dueOn) return 1;
      return a.title.localeCompare(b.title);
    });
  const done = tasks
    .filter((t) => t.doneOn)
    .sort((a, b) => (b.doneOn ?? "").localeCompare(a.doneOn ?? ""));
  return { open, done };
}

/** "12 Oct" — a stored day, never a stand-in. */
export function dayShort(iso: string): string {
  const d = new Date(iso + "T00:00:00Z");
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

/** Plain fact, no urgency: "Due 12 Oct" or, once past, "Due 3 Oct, open". */
export function dueText(dueOn: string, todayIso: string): string {
  return dueOn < todayIso ? `Due ${dayShort(dueOn)}, open` : `Due ${dayShort(dueOn)}`;
}

/**
 * The add-a-goal form's horizon choice (#72). Two option groups instead of a
 * bare date field: how far out (short or long term), then whether it has a
 * date. The date input is only offered for "By a date".
 *
 * Storage is unchanged: a short-term goal is a Task (due date), a long-term
 * one a Goal (target date). Nothing here is stored as a "horizon" value.
 */
export type Horizon = "short" | "long";
export type DateChoice = "none" | "date";

export const HORIZONS: { value: Horizon; label: string }[] = [
  { value: "short", label: "Short term" },
  { value: "long", label: "Long term" },
];
export const DATE_CHOICES: { value: DateChoice; label: string }[] = [
  { value: "none", label: "No date" },
  { value: "date", label: "By a date" },
];

/** What the date is called for each horizon, as the list shows it. */
export function dateLabel(horizon: Horizon): string {
  return horizon === "short" ? "Due date" : "Target date";
}

/**
 * Check the horizon and date choices. "By a date" needs a real date; "No
 * date" saves none, even if a date was typed before switching back.
 */
export function checkHorizon(raw: {
  horizon: string;
  when: string;
  date?: string | null;
}): Checked<{ horizon: Horizon; date: string | null }> {
  if (raw.horizon !== "short" && raw.horizon !== "long") {
    return { ok: false, reason: "choose short term or long term" };
  }
  if (raw.when === "none") return { ok: true, value: { horizon: raw.horizon, date: null } };
  if (raw.when !== "date") return { ok: false, reason: "choose No date or By a date" };
  const date = clean(raw.date);
  if (!date) return { ok: false, reason: "pick the date, or choose No date" };
  if (!isRealDay(date)) return { ok: false, reason: "that is not a real date" };
  return { ok: true, value: { horizon: raw.horizon, date } };
}

/* ------------------------------------------------------------------------ */
/* Goal activity (#74): which goals are going quiet or resting.             */
/* ------------------------------------------------------------------------ */

/** Days without activity after which a goal is "going quiet" (from day 15). */
export const QUIET_AFTER_DAYS = 14;
/** Days without activity after which a goal is "resting" (from day 31). */
export const RESTING_AFTER_DAYS = 30;

export type GoalActivityState = "active" | "quiet" | "resting";

export interface GoalActivity {
  state: GoalActivityState;
  /** One plain line saying why, e.g. "Last logged 19 days ago". */
  why: string;
  /** No habit linked: nothing logged can show activity for this goal. */
  noHabit: boolean;
  /** Latest logged day across the linked habits, or null. */
  lastLoggedOn: string | null;
}

const DAY_MS = 86_400_000;
const dayNum = (iso: string) => Date.parse(iso + "T00:00:00Z") / DAY_MS;
/** Whole days from `a` to `b` (both YYYY-MM-DD). */
export const daysFrom = (a: string, b: string) => Math.round(dayNum(b) - dayNum(a));

/** The person's local calendar day of an ISO timestamp. */
export function localDay(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const ago = (n: number) => (n === 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`);

/**
 * A goal's activity state, worked out from what is recorded: the latest log
 * across its linked habits, its target date, and when the goal itself was
 * created or last changed. Rules (Jason, #74):
 *
 * - A target date that passed more than QUIET_AFTER_DAYS ago: resting. One
 *   that passed within that window: going quiet. This wins over logs and
 *   changes: only moving the date makes such a goal active again (the help
 *   text on the goals list says so).
 * - Otherwise the most recent of last log, last change and creation counts:
 *   up to QUIET_AFTER_DAYS ago is active, up to RESTING_AFTER_DAYS is going
 *   quiet, longer is resting.
 * - No habit linked and a target date still ahead: active.
 * - Nothing dated at all (a goal from before dates were kept, with no logs):
 *   active, because its age is unknown and guessing one would be invented.
 *   The no-habit warning still shows.
 *
 * Only "logged" entries count; a skip is a record, not activity.
 */
export function goalActivity(
  goal: Pick<Goal, "targetDate" | "createdAt" | "updatedAt">,
  linkedMetricIds: readonly string[],
  entries: readonly Pick<Entry, "metricId" | "observedOn" | "state">[],
  today: string,
  dayOf: (iso: string) => string = localDay,
): GoalActivity {
  const linked = new Set(linkedMetricIds);
  const noHabit = linked.size === 0;
  let lastLoggedOn: string | null = null;
  for (const e of entries) {
    if (e.state !== "logged" || !linked.has(e.metricId) || e.observedOn > today) continue;
    if (!lastLoggedOn || e.observedOn > lastLoggedOn) lastLoggedOn = e.observedOn;
  }
  const base = { noHabit, lastLoggedOn };

  if (goal.targetDate && goal.targetDate < today) {
    const past = daysFrom(goal.targetDate, today);
    return {
      ...base,
      state: past > QUIET_AFTER_DAYS ? "resting" : "quiet",
      why: `Target date passed ${ago(past)}`,
    };
  }
  if (noHabit && goal.targetDate) {
    return { ...base, state: "active", why: "Target date still ahead" };
  }

  // A goal never changed since it was added reads "Added", not "Last changed".
  const changedOn =
    goal.updatedAt && goal.updatedAt !== goal.createdAt ? dayOf(goal.updatedAt) : null;
  const createdOn = goal.createdAt ? dayOf(goal.createdAt) : null;
  const candidates: { day: string; line: (n: number) => string }[] = [];
  if (lastLoggedOn) candidates.push({ day: lastLoggedOn, line: (n) => `Last logged ${ago(n)}` });
  if (changedOn) candidates.push({ day: changedOn, line: (n) => `Last changed ${ago(n)}` });
  else if (createdOn) candidates.push({ day: createdOn, line: (n) => `Added ${ago(n)}` });
  if (candidates.length === 0) {
    return {
      ...base,
      state: "active",
      why: noHabit ? "Added before dates were kept" : "Nothing logged yet; added before dates were kept",
    };
  }
  // most recent wins; a log beats a change on the same day
  const latest = candidates.reduce((a, b) => (b.day > a.day ? b : a));
  const n = Math.max(0, daysFrom(latest.day, today));
  const state: GoalActivityState =
    n > RESTING_AFTER_DAYS ? "resting" : n > QUIET_AFTER_DAYS ? "quiet" : "active";
  const why =
    latest.line(n) + (!lastLoggedOn && !noHabit ? "; nothing logged on its habits yet" : "");
  return { ...base, state, why };
}

/** The goals-list filters. "all" shows every goal. */
export const GOAL_FILTERS = [
  { value: "all", label: "All" },
  { value: "quiet", label: "Going quiet" },
  { value: "resting", label: "Resting" },
  { value: "no_habit", label: "No habit" },
] as const;
export type GoalFilter = (typeof GOAL_FILTERS)[number]["value"];

export function matchesGoalFilter(a: GoalActivity, f: GoalFilter): boolean {
  if (f === "all") return true;
  if (f === "no_habit") return a.noHabit;
  return a.state === f;
}
