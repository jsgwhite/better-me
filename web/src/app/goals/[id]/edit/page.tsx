/**
 * /goals/[id]/edit — edit a goal in the same form that creates one.
 *
 * Server shell: reads the goal, the areas, all measures (to offer for
 * association) and the goal's current areas/measures, then renders NewGoalForm
 * in edit mode (prefilled). force-dynamic because it reads mutable data.
 */
import Link from "next/link";
import { notFound } from "next/navigation";
import { NewGoalForm } from "@/components/new-goal-form";
import { getStore } from "@/lib/store";
import type { AreaId } from "@/lib/piem";

export const dynamic = "force-dynamic";

export default async function EditGoalPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const snap = await getStore().read();
  const goal = snap.goals.find((g) => g.id === id);
  if (!goal) notFound();

  const initialAreaIds = (snap.goalAreas ?? [])
    .filter((x) => x.goalId === id)
    .map((x) => x.areaId as AreaId);
  const initialMetricIds = (snap.goalMetrics ?? [])
    .filter((x) => x.goalId === id)
    .map((x) => x.metricId);

  return (
    <div className="mx-auto max-w-2xl p-8">
      <p className="mb-4 text-sm">
        <Link href={`/goals/${id}`} className="text-neutral-400 hover:text-neutral-200">
          ← Back to the goal
        </Link>
      </p>
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Edit goal</h1>
      <p className="mb-7 max-w-prose text-sm text-neutral-400">
        Change the statement, the areas it sits in, the measures it&apos;s tracked
        by, or its note. Measuring stays optional.
      </p>
      <NewGoalForm
        areas={snap.areas}
        goal={goal}
        allMetrics={snap.metrics}
        initialAreaIds={initialAreaIds}
        initialMetricIds={initialMetricIds}
      />
    </div>
  );
}
