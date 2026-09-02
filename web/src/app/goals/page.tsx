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
import { entries, goals, metrics, tasks, TODAY } from "@/lib/fixtures";
import { coverage, type Goal, type Metric } from "@/lib/measurements";

export default function GoalsPage() {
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
          <GoalCard key={g.id} goal={g} />
        ))}
      </ul>
    </div>
  );
}

function GoalCard({ goal }: { goal: Goal }) {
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

        {metric && <Sparkline metric={metric} />}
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

/** Inline SVG, rendered on the server — no charting library, no client JS. */
function Sparkline({ metric }: { metric: Metric }) {
  const pts = entries
    .filter((e) => e.metricId === metric.id && e.state === "logged" && e.value !== undefined)
    .sort((a, b) => a.observedOn.localeCompare(b.observedOn))
    .slice(-30);

  if (pts.length < 2) return null;

  const w = 132;
  const h = 34;
  const vals = pts.map((p) => p.value!);
  const refs = [metric.target, metric.bandLow, metric.bandHigh].filter(
    (n): n is number => n !== undefined,
  );
  const lo = Math.min(...vals, ...refs);
  const hi = Math.max(...vals, ...refs);
  const span = hi - lo || 1;
  const x = (i: number) => (i / (pts.length - 1)) * w;
  const y = (v: number) => h - ((v - lo) / span) * h;

  const d = pts
    .map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value!).toFixed(1)}`)
    .join(" ");

  return (
    <svg
      width={w}
      height={h}
      className="shrink-0 overflow-visible"
      role="img"
      aria-label={`${metric.name}, last ${pts.length} logged days`}
    >
      {/* shaded band for band goals — the target region, not a pass/fail line */}
      {metric.bandLow !== undefined && metric.bandHigh !== undefined && (
        <rect
          x={0}
          width={w}
          y={y(metric.bandHigh)}
          height={Math.max(1, y(metric.bandLow) - y(metric.bandHigh))}
          className="fill-emerald-900/25"
        />
      )}
      {metric.target !== undefined && (
        <line
          x1={0}
          x2={w}
          y1={y(metric.target)}
          y2={y(metric.target)}
          stroke="currentColor"
          className="text-neutral-700"
          strokeDasharray="2 3"
        />
      )}
      <path
        d={d}
        fill="none"
        stroke="currentColor"
        className="text-amber-600"
        strokeWidth={1.5}
      />
    </svg>
  );
}
