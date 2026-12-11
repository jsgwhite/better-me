"use server";

/**
 * Writes for the Goals screen (ongoing goals, and short-term goals stored as tasks). SERVER ONLY.
 *
 * Every input is re-checked here against the store's own rows (checkGoal /
 * checkTodo), whatever the client claims. Each action returns a result
 * rather than throwing and refuses on a read-only copy.
 */
import { revalidatePath } from "next/cache";
import { getStore } from "@/lib/store";
import { today } from "@/lib/today";
import { checkGoal, checkTodo } from "@/lib/plans";

export interface PlanResult {
  saved: boolean;
  reason?: string;
  id?: string;
}

function refresh() {
  revalidatePath("/plans");
  revalidatePath("/goals");
  revalidatePath("/");
}

async function run(fn: () => Promise<PlanResult>): Promise<PlanResult> {
  const store = getStore();
  if (!store.writable) return { saved: false, reason: "this copy is running read-only" };
  try {
    const r = await fn();
    if (r.saved) refresh();
    return r;
  } catch (err) {
    return { saved: false, reason: err instanceof Error ? err.message : "the write did not complete" };
  }
}

export async function addGoal(raw: {
  statement: string;
  targetDate?: string | null;
  note?: string | null;
  metricIds?: string[];
}): Promise<PlanResult> {
  return run(async () => {
    const store = getStore();
    const snap = await store.read();
    const c = checkGoal(raw, snap);
    if (!c.ok) return { saved: false, reason: c.reason };
    const g = await store.createGoal({
      statement: c.value.statement,
      metricId: null,
      ...(c.value.targetDate ? { targetDate: c.value.targetDate } : {}),
      ...(c.value.note ? { note: c.value.note } : {}),
    });
    if (c.value.metricIds.length) await store.setGoalMetrics(g.id, c.value.metricIds);
    return { saved: true, id: g.id };
  });
}

export async function addTodo(raw: {
  title: string;
  dueOn?: string | null;
  goalId?: string | null;
  metricIds?: string[];
}): Promise<PlanResult> {
  return run(async () => {
    const store = getStore();
    const snap = await store.read();
    const c = checkTodo(raw, snap);
    if (!c.ok) return { saved: false, reason: c.reason };
    const t = await store.createTask({
      goalId: c.value.goalId,
      title: c.value.title,
      ...(c.value.dueOn ? { dueOn: c.value.dueOn } : {}),
    });
    if (c.value.metricIds.length) await store.setTaskMetrics(t.id, c.value.metricIds);
    return { saved: true, id: t.id };
  });
}

/** Done date is set here, from the server's own clock, never the client's. */
export async function setTodoDone(id: string, done: boolean): Promise<PlanResult> {
  return run(async () => {
    const store = getStore();
    const snap = await store.read();
    if (!snap.tasks.some((t) => t.id === id)) return { saved: false, reason: "that short-term goal no longer exists" };
    await store.updateTask(id, { doneOn: done ? today() : undefined });
    return { saved: true, id };
  });
}

export async function setGoalHabits(goalId: string, metricIds: string[]): Promise<PlanResult> {
  return run(async () => {
    const store = getStore();
    const snap = await store.read();
    if (!snap.goals.some((g) => g.id === goalId)) return { saved: false, reason: "that goal no longer exists" };
    const known = new Set(snap.metrics.map((m) => m.id));
    if (!metricIds.every((m) => known.has(m))) return { saved: false, reason: "one of those habits no longer exists" };
    await store.setGoalMetrics(goalId, [...new Set(metricIds)]);
    return { saved: true, id: goalId };
  });
}

export async function setTodoHabits(taskId: string, metricIds: string[]): Promise<PlanResult> {
  return run(async () => {
    const store = getStore();
    const snap = await store.read();
    if (!snap.tasks.some((t) => t.id === taskId)) return { saved: false, reason: "that short-term goal no longer exists" };
    const known = new Set(snap.metrics.map((m) => m.id));
    if (!metricIds.every((m) => known.has(m))) return { saved: false, reason: "one of those habits no longer exists" };
    await store.setTaskMetrics(taskId, [...new Set(metricIds)]);
    return { saved: true, id: taskId };
  });
}

export async function removeGoal(id: string): Promise<PlanResult> {
  return run(async () => {
    await getStore().deleteGoal(id);
    return { saved: true };
  });
}

export async function removeTodo(id: string): Promise<PlanResult> {
  return run(async () => {
    await getStore().deleteTask(id);
    return { saved: true };
  });
}
