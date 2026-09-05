/**
 * /goals — Goals & tasks.
 *
 * SERVER component (no "use client"). Reads data and renders on the server,
 * shipping zero JS for everything except the <QuickLog> island.
 *
 * Creating this file IS registering the route. The rail links to it via
 * src/lib/nav.ts; there is no router table to update.
 */
import { QuickLog } from "@/components/quick-log";
import { TODAY } from "@/lib/fixtures";
import { getStore } from "@/lib/store";
import {
  coverage,
  type Entry,
  type Goal,
  type Metric,
  type Task,
} from "@/lib/measurements";
import { Sparkline } from "@/components/sparkline";

/**
 * Reads mutable data, so it must never be statically prerendered.
 *
 * Without this, `next build` renders the page once against the database as it
 * was AT BUILD TIME and serves that forever -- which made the store look
 * broken: a value saved through QuickLog was really in SQLite, but the page
 * kept showing the build-time snapshot. Caught by the persistence gate.
 */
export const dynamic = "force-dynamic";

export default async function GoalsPage() {
  const { entries, goals, metrics, tasks } = await getStore().read();

  return (
    <div className="mx-auto max-w-4xl p-8">
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">
        Goals &amp; tasks
      </h1>
      <p className="mb-7 max-w-prose text-sm text-neutral-400">
        A record, not a scoreboard. Gaps are information, not failure.
      </p>

      <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
        Log for a day
      </h2>
      <QuickLog metrics={metrics} initialEntries={entries} today={TODAY} />

      <h2 className="mb-3 mt-9 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
        Goals
      </h2>
      <ul className="space-y-3">
        {goals.map((g) => (
          <GoalCard
            key={g.id}
            goal={g}
            metrics={metrics}
            entries={entries}
            tasks={tasks}
          />
        ))}
      </ul>
    </div>
  );
}

function GoalCard({
  goal,
  metrics,
  entries,
  tasks,
}: {
  goal: Goal;
  metrics: Metric[];
  entries: Entry[];
  tasks: Task[];
}) {
  const metric = metrics.find((m) => m.id === goal.metricId);
  const mine = tasks.filter((t) => t.goalId === goal.id);
  const done = mine.filter((t) => t.doneOn).length;

  return (
    <li className="rounded-lg border border-neutral-800 bg-neutral-950 p-4">
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-medium">{goal.statement}</h3>

          {metric ? (
            /* Coverage, not a streak: a caveat on the chart, deliberately
               rendered smaller and greyer than the data it describes. */
            <p className="mt-1 text-[11px] text-neutral-400">
              {metric.name} · logged {coverage(entries, metric.id, 30, TODAY)} of
              the last 30 days
            </p>
          ) : (
            <p className="mt-1 text-xs italic text-neutral-400">
              Not measured — tracked with steps and notes
            </p>
          )}

          {goal.note && (
            <p className="mt-2 border-l-2 border-neutral-800 pl-3 text-xs text-neutral-400">
              {goal.note}
            </p>
          )}
        </div>

        {metric && <Sparkline metric={metric} entries={entries} />}
      </div>

      {mine.length > 0 && (
        <>
          <ul className="mt-3 space-y-1 border-t border-neutral-800 pt-3">
            {mine.map((t) => (
              <li key={t.id} className="flex items-center gap-2 text-sm">
                <span className={t.doneOn ? "text-emerald-500" : "text-neutral-400"}>
                  {t.doneOn ? "✓" : "○"}
                </span>
                <span className={t.doneOn ? "text-neutral-400 line-through" : ""}>
                  {t.title}
                </span>
                {/* Estimate and actual sit side by side in the same neutral
                    grey. No delta, no percentage, no colour — the data is for
                    calibrating future estimates, not judging past ones. */}
                {t.estimateMinutes !== undefined && (
                  <span className="ml-auto shrink-0 text-[11px] tabular-nums text-neutral-400">
                    {t.actualMinutes !== undefined
                      ? `est ${t.estimateMinutes}m · took ${t.actualMinutes}m`
                      : `est ${t.estimateMinutes}m`}
                  </span>
                )}
              </li>
            ))}
          </ul>
          {/* "3 of 7 steps", never a percentage — a percentage implies the
              denominator is correct, and a goal's step list never is. */}
          <p className="mt-2 text-[11px] text-neutral-400">
            {done} of {mine.length} steps done
          </p>
        </>
      )}
    </li>
  );
}
