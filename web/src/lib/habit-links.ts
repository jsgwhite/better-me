/**
 * Which goal or routine each habit belongs to, for the habits log's filter and
 * the small labels on each row (#94).
 *
 * Pure: everything comes in as plain lists from the Snapshot, so the filter
 * and the labels can be tested without a store or a browser.
 *
 * Association only. A label says "this habit is linked to that goal", never
 * how the goal is going: no colour for progress, no count, no score.
 */
import type { Goal, Task } from "./measurements";
import type { Routine, RoutineStep } from "./routines";

export type HabitLinkKind = "goal" | "routine";

export interface HabitLink {
  kind: HabitLinkKind;
  /** stable filter value, e.g. "goal:g_sleep", "task:t_1", "routine:r_am" */
  key: string;
  name: string;
  /**
   * Position of this goal or routine in the store's own lists (goals, then
   * short-term goals, then routines), so the filter menu can follow it.
   */
  order?: number;
}

export interface HabitLinkInput {
  goals: Goal[];
  /** short-term goals are stored as Task rows (the former todos) */
  tasks: Task[];
  goalMetrics: { goalId: string; metricId: string }[];
  taskMetrics: { taskId: string; metricId: string }[];
  routines: Routine[];
  routineSteps: RoutineStep[];
}

/** The filter value meaning "every habit". */
export const ALL_HABITS = "all";

/**
 * metricId -> its goals then its routines, each listed once, in the order
 * the goals and routines themselves are listed.
 *
 * - An ongoing goal links through `goalMetrics` and its primary `metricId`.
 * - A short-term goal links through `taskMetrics`; a finished one (doneOn
 *   set) is left out, since it is no longer something being worked on.
 * - A routine links only through a measure step that names one habit. A
 *   "log the day" step (metricId null) logs whatever is tracked, so it is
 *   not a link to any particular habit: counting it would put the same
 *   routine name on every row and make the filter show everything.
 */
export function habitLinks(input: HabitLinkInput): Map<string, HabitLink[]> {
  const out = new Map<string, HabitLink[]>();
  const add = (metricId: string, link: HabitLink) => {
    const list = out.get(metricId) ?? [];
    if (!list.some((l) => l.key === link.key)) list.push(link);
    out.set(metricId, list);
  };

  let order = 0;
  for (const g of input.goals) {
    const link: HabitLink = { kind: "goal", key: `goal:${g.id}`, name: g.statement, order: order++ };
    if (g.metricId) add(g.metricId, link);
    for (const gm of input.goalMetrics) {
      if (gm.goalId === g.id) add(gm.metricId, link);
    }
  }
  for (const t of input.tasks) {
    if (t.doneOn) continue;
    const link: HabitLink = { kind: "goal", key: `task:${t.id}`, name: t.title, order: order++ };
    for (const tm of input.taskMetrics) {
      if (tm.taskId === t.id) add(tm.metricId, link);
    }
  }
  for (const r of input.routines) {
    const link: HabitLink = { kind: "routine", key: `routine:${r.id}`, name: r.name, order: order++ };
    for (const s of input.routineSteps) {
      if (s.routineId === r.id && s.kind === "measure" && s.metricId) add(s.metricId, link);
    }
  }
  return out;
}

/**
 * What the filter offers: only goals and routines that at least one of the
 * shown habits belongs to, goals first. A goal with no habit would filter
 * the table down to nothing, so it is not offered.
 */
export function filterOptions(
  metricIds: string[],
  links: Map<string, HabitLink[]>,
): { goals: HabitLink[]; routines: HabitLink[] } {
  const shown = new Set(metricIds);
  const carried = new Set<string>();
  for (const [metricId, list] of links) {
    if (shown.has(metricId)) for (const l of list) carried.add(l.key);
  }
  // In the store's order (goals, short-term goals, routines), not the map's
  // order, which follows the habits: g1 and g3 on one habit would otherwise
  // come before g2.
  const byKey = new Map<string, HabitLink>();
  for (const list of links.values()) {
    for (const l of list) if (carried.has(l.key) && !byKey.has(l.key)) byKey.set(l.key, l);
  }
  const sorted = [...byKey.values()].sort(
    (a, b) => (a.order ?? Infinity) - (b.order ?? Infinity),
  );
  const goals = sorted.filter((l) => l.kind === "goal");
  const routines = sorted.filter((l) => l.kind === "routine");
  return { goals, routines };
}

/** True when `filter` is "all" or one of the options the menu offers. */
export function isOfferedFilter(
  filter: string,
  options: { goals: HabitLink[]; routines: HabitLink[] } | null,
): boolean {
  if (filter === ALL_HABITS) return true;
  if (!options) return false;
  return [...options.goals, ...options.routines].some((o) => o.key === filter);
}

/**
 * The habits to show for a filter value. "all", or a value no shown habit
 * carries any more (a goal deleted elsewhere since the page loaded), shows
 * everything rather than an empty table.
 */
export function visibleHabits<M extends { id: string }>(
  metrics: M[],
  links: Map<string, HabitLink[]>,
  filter: string,
): M[] {
  if (filter === ALL_HABITS) return metrics;
  const matching = metrics.filter((m) => links.get(m.id)?.some((l) => l.key === filter));
  return matching.length > 0 ? matching : metrics;
}
