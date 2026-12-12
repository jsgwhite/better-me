"use server";

/**
 * Creating and editing routines / check-ins. SERVER ONLY.
 *
 * Same shape as goals/actions.ts: each returns a result rather than throwing
 * (the caller is a UI action), and each checks `store.writable` first so a
 * read-only copy reports honestly instead of pretending to save. There is no
 * "run" or "complete" action by design — whether a routine happened today is
 * derived from the day's real rows, never recorded here.
 */

import { revalidatePath } from "next/cache";
import { getStore } from "@/lib/store";
import { HHMM, type Routine, type RoutineStep, type RoutinePart } from "@/lib/routines";
import { DEFAULT_ROUTINES } from "@/lib/routine-defaults";

export interface WriteResult {
  saved: boolean;
  /** why not — plain words, shown to the person */
  reason?: string;
  /** the created row's id, when a create succeeded */
  id?: string;
}

function refresh(): void {
  revalidatePath("/goals");
  // covers /goals/routines and /goals/routines/[id]/run in one call
  revalidatePath("/goals/routines", "layout");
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

// ---- routines -------------------------------------------------------------

export async function createRoutine(
  input: Omit<Routine, "id">,
): Promise<WriteResult> {
  return guard(
    () => getStore().createRoutine(input),
    (r) => ({ saved: true, id: r.id }),
  );
}

export async function updateRoutine(
  id: string,
  patch: Partial<Omit<Routine, "id">>,
): Promise<WriteResult> {
  if ("timeOfDay" in patch) {
    // roughly when: 24-hour HH:MM, or blank to clear it (stored as NULL)
    const raw: unknown = patch.timeOfDay ?? "";
    if (typeof raw !== "string") {
      return { saved: false, reason: "Use a 24-hour time like 21:30, or leave it blank." };
    }
    const t = raw.trim();
    if (t && !HHMM.test(t)) {
      return { saved: false, reason: "Use a 24-hour time like 21:30, or leave it blank." };
    }
    patch = { ...patch, timeOfDay: t || undefined };
  }
  return guard(() => getStore().updateRoutine(id, patch));
}

export async function deleteRoutine(id: string): Promise<WriteResult> {
  return guard(() => getStore().deleteRoutine(id));
}

export async function reorderRoutines(orderedIds: string[]): Promise<WriteResult> {
  return guard(() => getStore().reorderRoutines(orderedIds));
}

// ---- steps ----------------------------------------------------------------

export async function addStep(
  routineId: string,
  input: Omit<RoutineStep, "id" | "routineId">,
): Promise<WriteResult> {
  return guard(
    () => getStore().addStep(routineId, input),
    (s) => ({ saved: true, id: s.id }),
  );
}

export async function updateStep(
  id: string,
  patch: Partial<Omit<RoutineStep, "id" | "routineId">>,
): Promise<WriteResult> {
  return guard(() => getStore().updateStep(id, patch));
}

export async function deleteStep(id: string): Promise<WriteResult> {
  return guard(() => getStore().deleteStep(id));
}

export async function reorderSteps(
  routineId: string,
  orderedIds: string[],
): Promise<WriteResult> {
  return guard(() => getStore().reorderSteps(routineId, orderedIds));
}

// ---- text-step answers ----------------------------------------------------

export async function saveStepResponse(
  stepId: string,
  observedOn: string,
  text: string,
): Promise<WriteResult> {
  const trimmed = text.trim();
  return guard(() =>
    trimmed
      ? getStore().putStepResponse({ stepId, observedOn, text: trimmed })
      : getStore().putStepResponse({ stepId, observedOn, clear: true }),
  );
}

// ---- prefill from a suggested routine -------------------------------------
//
// Writes rows ONLY when called (a tap in the builder). The defaults are never
// seeded implicitly — this is the one path that turns a suggestion into rows.

export async function startFromDefault(part: RoutinePart): Promise<WriteResult> {
  const def = DEFAULT_ROUTINES.find((d) => d.part === part);
  if (!def) return { saved: false, reason: "no suggestion for that part" };
  return guard(
    async () => {
      const store = getStore();
      const routine = await store.createRoutine({
        name: def.name,
        part: def.part,
        timeOfDay: def.timeOfDay,
        remind: false,
      });
      for (const step of def.steps) {
        await store.addStep(routine.id, {
          kind: step.kind,
          metricId: step.metricId ?? null,
          prompt: step.prompt,
        });
      }
      return routine;
    },
    (r) => ({ saved: true, id: r.id }),
  );
}
