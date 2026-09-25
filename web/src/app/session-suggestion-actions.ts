"use server";

/**
 * Turning a model-proposed suggestion (counsellor-turn.ts's `TurnSuggestion`)
 * into something real. SERVER ONLY, called only from an explicit "Add" click
 * — nothing here runs off the back of a model reply arriving.
 *
 * The link back to the session reuses `Insight` exactly as `raiseIssue` in
 * insight-actions.ts already does for a suggested goal: no new table, no new
 * shape. A habit becomes a metric plus one linked insight; a routine becomes
 * a routine, one metric per bundled habit, and one linked insight naming
 * what was created (Insight has no routineId of its own, so the insight text
 * carries that rather than leaving the routine unlinked).
 *
 * A suggested habit CAN carry a measurement kind now — counsellor-turn.ts's
 * `TurnSuggestion.measure`, filled by the model only when the person's own
 * words gave a number, unit, or frequency (never invented). When it's
 * absent, this still falls back to the original plain yes/no habit, the
 * simplest kind, editable afterwards like any other.
 */

import { revalidatePath } from "next/cache";
import { getStore } from "@/lib/store";
import { today } from "@/lib/today";
import type { Evaluation, ValueKind } from "@/lib/measurements";

export interface AcceptResult {
  saved: boolean;
  reason?: string;
  /** the created metric's id (habit) or routine's id (routine) */
  id?: string;
}

export interface HabitMeasure {
  valueKind: ValueKind;
  evaluation: Evaluation;
  target?: number;
  unit?: string;
}

function refresh(): void {
  revalidatePath("/goals");
  revalidatePath("/goals/log");
  revalidatePath("/goals/routines", "layout");
  revalidatePath("/");
}

export async function acceptHabitSuggestion(
  sessionId: string,
  statement: string,
  rationale: string,
  measure?: HabitMeasure,
): Promise<AcceptResult> {
  const name = statement.trim();
  if (!name) return { saved: false, reason: "a habit needs a name" };
  const store = getStore();
  if (!store.writable) {
    return { saved: false, reason: "this copy is running read-only" };
  }
  try {
    const metric = await store.createMetric({
      name,
      valueKind: measure?.valueKind ?? "bool",
      evaluation: measure?.evaluation ?? "none",
      target: measure?.target,
      unit: measure?.unit,
    });
    await store.createInsight({
      text: rationale.trim() || name,
      source: "session",
      sessionId,
      metricId: metric.id,
      goalId: null,
      createdAt: new Date().toISOString(),
      observedOn: today(),
    });
    refresh();
    return { saved: true, id: metric.id };
  } catch (err) {
    return {
      saved: false,
      reason: err instanceof Error ? err.message : "the write did not complete",
    };
  }
}

export async function acceptRoutineSuggestion(
  sessionId: string,
  name: string,
  items: string[],
  rationale: string,
): Promise<AcceptResult> {
  const routineName = name.trim();
  const habits = items.map((i) => i.trim()).filter(Boolean);
  if (!routineName || habits.length === 0) {
    return { saved: false, reason: "a routine needs a name and at least one habit" };
  }
  const store = getStore();
  if (!store.writable) {
    return { saved: false, reason: "this copy is running read-only" };
  }
  try {
    const routine = await store.createRoutine({
      name: routineName,
      part: "other",
      remind: false,
    });
    for (const habit of habits) {
      const metric = await store.createMetric({
        name: habit,
        valueKind: "bool",
        evaluation: "none",
      });
      await store.addStep(routine.id, { kind: "measure", metricId: metric.id });
    }
    await store.createInsight({
      text: `${rationale.trim() || routineName} — created as a routine tracking: ${habits.join(", ")}.`,
      source: "session",
      sessionId,
      metricId: null,
      goalId: null,
      createdAt: new Date().toISOString(),
      observedOn: today(),
    });
    refresh();
    return { saved: true, id: routine.id };
  } catch (err) {
    return {
      saved: false,
      reason: err instanceof Error ? err.message : "the write did not complete",
    };
  }
}
