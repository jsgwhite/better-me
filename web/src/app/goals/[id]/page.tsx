/**
 * /goals/[id] — one goal in depth (design/goals — GoalDetail).
 *
 * Server component. Shows the goal's statement, the measure behind it (with
 * coverage and a sparkline, reusing the same honest chart as everywhere else),
 * its steps, and its note. Coverage is "N of the last 30 days", never a
 * percentage; an unmeasured goal says so plainly rather than faking a chart.
 */
import Link from "next/link";
import { notFound } from "next/navigation";
import { AreaIcon } from "@/components/piem";
import { Sparkline } from "@/components/sparkline";
import { CloseGoalButton } from "@/components/close-goal-button";
import { GoalMeasures } from "@/components/goal-measures";
import { getStore } from "@/lib/store";
import { today } from "@/lib/today";
import { coverage } from "@/lib/measurements";
import type { AreaId } from "@/lib/piem";

export const dynamic = "force-dynamic";

export default async function GoalDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { goals, metrics, entries, tasks, areas, goalAreas, goalMetrics } =
    await getStore().read();

  const goal = goals.find((g) => g.id === id);
  if (!goal) notFound();

  const myAreaIds = goalAreas
    .filter((x) => x.goalId === goal.id)
    .map((x) => x.areaId as AreaId);
  const myAreas = areas.filter((a) => myAreaIds.includes(a.id));
  const steps = tasks.filter((t) => t.goalId === goal.id);
  const done = steps.filter((t) => t.doneOn).length;

  // Every measure associated with the goal (many-to-many), not just the primary.
  const associatedIds = (goalMetrics ?? [])
    .filter((x) => x.goalId === goal.id)
    .map((x) => x.metricId);
  const measures = metrics.filter((m) => associatedIds.includes(m.id));

  return (
    <div className="mx-auto max-w-2xl p-8">
      <p className="mb-4 text-sm">
        <Link href="/goals" className="text-neutral-400 hover:text-neutral-200">
          ← Habits
        </Link>
      </p>

      <div className="mb-1 flex items-start gap-3">
        <span className="mt-1 flex shrink-0 gap-1">
          {myAreas.map((a) => (
            <AreaIcon key={a.id} area={a} size={18} title={a.name} />
          ))}
        </span>
        <h1 className="text-2xl font-semibold tracking-tight">{goal.statement}</h1>
      </div>

      {goal.note && (
        <p className="mb-6 mt-2 border-l-2 border-neutral-800 pl-3 text-sm text-neutral-400">
          {goal.note}
        </p>
      )}

      <section className="mb-8 mt-6 space-y-5 rounded-lg border border-neutral-700 bg-neutral-950 p-5">
        {measures.length > 0 ? (
          measures.map((metric) => (
            <div key={metric.id}>
              <div className="mb-2 flex flex-wrap items-baseline gap-3">
                <h2 className="text-base font-medium text-neutral-100">
                  {metric.name}
                </h2>
                <span className="text-xs text-neutral-400">
                  logged {coverage(entries, metric.id, 30, today())} of the last
                  30 days
                </span>
              </div>
              <Sparkline metric={metric} entries={entries} />
            </div>
          ))
        ) : (
          <p className="text-sm italic text-neutral-400">
            Not measured — tracked with steps and notes. That is a deliberate
            choice, not a gap.
          </p>
        )}
      </section>

      <GoalMeasures
        goalId={goal.id}
        areas={areas}
        allMetrics={metrics}
        associatedIds={associatedIds}
      />

      {steps.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
            Steps
          </h2>
          <ul className="space-y-1">
            {steps.map((t) => (
              <li key={t.id} className="flex items-center gap-2 text-sm">
                <span className={t.doneOn ? "text-emerald-500" : "text-neutral-400"}>
                  {t.doneOn ? "✓" : "○"}
                </span>
                <span className={t.doneOn ? "text-neutral-400 line-through" : ""}>
                  {t.title}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-neutral-400">
            {done} of {steps.length} steps done
          </p>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-3">
        {measures.length > 0 && (
          <Link
            href="/goals/log"
            className="rounded bg-amber-700 px-4 py-2 text-sm font-medium text-amber-50 hover:bg-amber-600"
          >
            Log today
          </Link>
        )}
        <Link
          href={`/goals/${goal.id}/edit`}
          className="rounded border border-neutral-700 px-4 py-2 text-sm text-neutral-200 hover:border-neutral-500"
        >
          Edit goal
        </Link>
        <CloseGoalButton id={goal.id} />
      </div>
    </div>
  );
}
