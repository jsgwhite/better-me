/**
 * Goals ("ongoing") and todos ("short term") — pure input checks and view
 * shaping. No React, no store.
 *
 * A todo is the existing Task. Both goals and todos may link to any number of
 * habits (zero is valid); a link is association only and carries no meaning
 * beyond "these belong together" — see schema.ts task_metrics.
 */
import type { Goal, Metric, Task } from "./measurements";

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
