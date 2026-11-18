/**
 * /goals/routines — build and edit your check-ins.
 *
 * A routine is an ordered set of steps you can run together — an aspiration for
 * the day, never a rule. This is the editing surface; running one lives at
 * /goals/routines/[id]/run. Server shell; the editing is one client island.
 */
import { getStore } from "@/lib/store";
import { StepBackLink } from "@/components/step-tabs";
import { RoutineBuilder } from "@/components/routine-builder";

export const dynamic = "force-dynamic";

export default async function RoutinesPage() {
  const snap = await getStore().read();
  const routines = snap.routines ?? [];
  const routineSteps = snap.routineSteps ?? [];
  const metrics = (snap.metrics ?? []).map((m) => ({ id: m.id, name: m.name }));

  return (
    <div className="mx-auto max-w-3xl p-8">
      <StepBackLink href="/goals" label="Habits" />
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Routines</h1>
      <p className="mb-7 max-w-prose text-sm text-neutral-400">
        A routine is a short set of steps you can run together — a proposal for
        the day, never a rule. Every step is also runnable on its own, any time.
        A cue (&ldquo;after the pharmacy visit&rdquo;) ties a routine to
        something you already do each day.
        Nothing here schedules or reminds you.
      </p>
      <RoutineBuilder
        routines={routines}
        steps={routineSteps}
        metrics={metrics}
      />
    </div>
  );
}
