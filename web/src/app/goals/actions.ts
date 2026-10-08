"use server";

/**
 * Creating and editing habits, goals, areas and tasks. SERVER ONLY.
 *
 * The same shape as log-actions.ts: each returns a result rather than throwing,
 * because the caller is a UI action; and each checks `store.writable` first, so
 * a read-only copy (a Tier-A host on the fixture fallback) reports honestly
 * instead of pretending to save. revalidatePath refreshes the screens that read
 * this data.
 *
 * The screens that call these arrive in a later PR; the write path lands first
 * so those screens have something to call.
 */

import { revalidatePath } from "next/cache";
import { getStore } from "@/lib/store";
import { today } from "@/lib/today";
import type { Goal, Metric, Task } from "@/lib/measurements";
import type { Area, AreaId } from "@/lib/piem";

export interface WriteResult {
  saved: boolean;
  /** why not — plain words, shown to the person */
  reason?: string;
  /** the created row's id, when a create succeeded */
  id?: string;
}

function refresh(): void {
  revalidatePath("/plans");
  revalidatePath("/goals");
  revalidatePath("/goals/log");
  revalidatePath("/do");
  revalidatePath("/");
}

async function guard<T>(
  run: () => Promise<T>,
  onOk: (v: T) => WriteResult = () => ({ saved: true }),
): Promise<WriteResult> {
  const store = getStore();
  if (!store.writable) {
    return { saved: false, reason: "this copy is running read-only" };
  }
  try {
    const v = await run();
    refresh();
    return onOk(v);
  } catch (err) {
    return {
      saved: false,
      reason: err instanceof Error ? err.message : "the write did not complete",
    };
  }
}

// ---- metrics (habits) -----------------------------------------------------

export async function createHabit(
  input: Omit<Metric, "id">,
  areaIds: AreaId[] = [],
): Promise<WriteResult> {
  return guard(
    async () => {
      const m = await getStore().createMetric(input);
      if (areaIds.length) await getStore().setMetricAreas(m.id, areaIds);
      return m;
    },
    (m) => ({ saved: true, id: m.id }),
  );
}

export async function updateHabit(
  id: string,
  patch: Partial<Omit<Metric, "id">>,
  areaIds?: AreaId[],
): Promise<WriteResult> {
  return guard(async () => {
    await getStore().updateMetric(id, patch);
    if (areaIds) await getStore().setMetricAreas(id, areaIds);
  });
}

export async function deleteHabit(id: string): Promise<WriteResult> {
  return guard(() => getStore().deleteMetric(id));
}

// ---- goals ----------------------------------------------------------------

export async function createGoal(
  input: Omit<Goal, "id">,
  areaIds: AreaId[] = [],
): Promise<WriteResult> {
  return guard(
    async () => {
      const g = await getStore().createGoal(input);
      if (areaIds.length) await getStore().setGoalAreas(g.id, areaIds);
      return g;
    },
    (g) => ({ saved: true, id: g.id }),
  );
}

/**
 * Create a goal from the /goals/new form, optionally with its own measure in
 * one go. A measure (metric) is created first so the goal can carry its id;
 * both are linked to the chosen areas. "Not measured" is a real choice — pass
 * measure: null and the goal is tracked with steps and notes alone.
 */
export async function createGoalWithMeasure(
  goal: Omit<Goal, "id" | "metricId">,
  measure: Omit<Metric, "id"> | null,
  areaIds: AreaId[] = [],
  associateMetricIds: string[] = [],
  /** set when this was started from inside a session, so it links back to it */
  sessionId?: string | null,
): Promise<WriteResult> {
  return guard(
    async () => {
      let metricId: string | null = null;
      if (measure) {
        const m = await getStore().createMetric(measure);
        metricId = m.id;
        if (areaIds.length) await getStore().setMetricAreas(m.id, areaIds);
      }
      const g = await getStore().createGoal({ ...goal, metricId });
      if (areaIds.length) await getStore().setGoalAreas(g.id, areaIds);
      // Associate every chosen measure (the new one plus any existing picks).
      const all = [...new Set([metricId, ...associateMetricIds].filter(Boolean))] as string[];
      if (all.length) await getStore().setGoalMetrics(g.id, all);
      // Started from a session? Leave the same linked breadcrumb an issue
      // leaves, so the session can show what it produced.
      if (sessionId) {
        await getStore().createInsight({
          text: goal.statement,
          source: "session",
          sessionId,
          goalId: g.id,
          metricId,
          createdAt: new Date().toISOString(),
          observedOn: today(),
        });
        revalidatePath(`/sessions/${sessionId}`);
      }
      return g;
    },
    (g) => ({ saved: true, id: g.id }),
  );
}

export async function updateGoal(
  id: string,
  patch: Partial<Omit<Goal, "id">>,
  areaIds?: AreaId[],
  metricIds?: string[],
): Promise<WriteResult> {
  return guard(async () => {
    await getStore().updateGoal(id, patch);
    if (areaIds) await getStore().setGoalAreas(id, areaIds);
    if (metricIds) await getStore().setGoalMetrics(id, metricIds);
  });
}

export async function deleteGoal(id: string): Promise<WriteResult> {
  return guard(() => getStore().deleteGoal(id));
}

/** Replace a goal's associated measures — used from the goal detail screen. */
export async function setGoalMeasures(
  goalId: string,
  metricIds: string[],
): Promise<WriteResult> {
  return guard(() => getStore().setGoalMetrics(goalId, metricIds));
}

/** Replace a todo's linked habits — association only. */
export async function setTaskMeasures(
  taskId: string,
  metricIds: string[],
): Promise<WriteResult> {
  return guard(() => getStore().setTaskMetrics(taskId, metricIds));
}

// ---- areas ("use four / name my own / none") ------------------------------

export async function setAreas(areas: Area[]): Promise<WriteResult> {
  return guard(() => getStore().setAreas(areas));
}

export async function renameArea(
  id: string,
  name: string,
  blurb?: string,
): Promise<WriteResult> {
  return guard(() => getStore().renameArea(id, name, blurb));
}

// ---- tasks ----------------------------------------------------------------

export async function createTask(input: Omit<Task, "id">): Promise<WriteResult> {
  return guard(
    () => getStore().createTask(input),
    (t) => ({ saved: true, id: t.id }),
  );
}

export async function updateTask(
  id: string,
  patch: Partial<Omit<Task, "id">>,
): Promise<WriteResult> {
  return guard(() => getStore().updateTask(id, patch));
}

export async function deleteTask(id: string): Promise<WriteResult> {
  return guard(() => getStore().deleteTask(id));
}
