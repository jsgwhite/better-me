/**
 * /goals/habits — manage what you're tracking.
 *
 * The Habits screen's own "What you're tracking" card now just shows a count
 * and an "Edit / add" link here — the same pattern /goals/routines already
 * uses for routines, so the two management surfaces read as one family.
 * Server shell; the editing is one client island.
 */
import { getStore } from "@/lib/store";
import { StepBackLink } from "@/components/step-tabs";
import { HabitManager } from "@/components/habit-manager";
import type { AreaId } from "@/lib/piem";

export const dynamic = "force-dynamic";

export default async function HabitsPage() {
  const snap = await getStore().read();
  const { metrics, areas, metricAreas, entries } = snap;
  const routines = snap.routines ?? [];
  const routineSteps = snap.routineSteps ?? [];

  const metricAreaMap: Record<string, AreaId[]> = {};
  for (const { metricId, areaId } of metricAreas) {
    metricAreaMap[metricId] = [...(metricAreaMap[metricId] ?? []), areaId];
  }

  return (
    <div className="mx-auto max-w-3xl p-8">
      <StepBackLink href="/goals" label="Habits" />
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">
        Manage habits
      </h1>
      <p className="mb-7 max-w-prose text-sm text-neutral-400">
        Add, remove, or look back over what you're tracking. Select more than
        one to delete them together or add them all to a routine at once.
      </p>
      <HabitManager
        metrics={metrics}
        areas={areas}
        metricAreaMap={metricAreaMap}
        entries={entries}
        routines={routines}
        routineSteps={routineSteps}
      />
    </div>
  );
}
