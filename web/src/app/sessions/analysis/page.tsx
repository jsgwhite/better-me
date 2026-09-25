import Link from "next/link";
import { sessions as fixtureSessions } from "@/lib/cbt-fixtures";
import { METRICS, getMetric } from "@/lib/session-metrics";
import { MetricChart } from "@/components/metric-chart";
import { topicExtractions } from "@/lib/transcript-fixtures";
import { aggregateTopics, unanalysedSentence } from "@/lib/topic-analysis";
import { ChalkTopicMap } from "@/components/chalk-topic-map";
import { ThreadList } from "@/components/thread-list";
import { ApproachesUsed } from "@/components/approaches-used";
import { sessionThreads } from "@/lib/session-threads";
import { getStore } from "@/lib/store";
import { today } from "@/lib/today";

/**
 * /sessions/analysis — the picture across sessions.
 *
 * Two parts:
 *  1. Topic map — what came up, when, how often. Scaffold: extraction runs on
 *     the one real transcript plus two sample sessions. The chalk drawing is a
 *     client island; the numbers behind it are always shown.
 *  2. The multi-metric dashboard, moved here from /sessions. Stays a server
 *     component driven by ?metric= so it ships no JS.
 */
export const dynamic = "force-dynamic";

export default async function SessionsAnalysisPage({
  searchParams,
}: {
  searchParams: Promise<{ metric?: string }>;
}) {
  const { metric: requested } = await searchParams;
  const snap = await getStore().read();
  // Every thread a session has raised, oldest first — see session-threads.ts
  // for why that ordering is the honest one.
  const { threads, orphanGoalCount } = sessionThreads(
    {
      insights: snap.insights ?? [],
      goals: snap.goals,
      tasks: snap.tasks,
      metrics: snap.metrics,
      entries: snap.entries,
      sessions: snap.sessions,
      goalMetrics: snap.goalMetrics ?? [],
    },
    { today: today() },
  );
  const neverLogged = threads.filter((t) =>
    t.measures.every((m) => m.lastLoggedOn === null),
  ).length;
  const metric = getMetric(requested ?? "") ?? METRICS[0];
  // Real sessions, not the fixture set — this dashboard used to chart 7
  // hardcoded demo sessions regardless of what anyone had actually done,
  // which is a big part of why it never looked like it reflected real use.
  const points = metric.extract(snap.sessions);

  // Topic extraction has no real pipeline yet (see the note rendered below) —
  // this section is still fixture-only, the one part of this page that is.
  const ordinalOf = (id: string) =>
    fixtureSessions.find((s) => s.id === id)?.ordinal ?? 0;
  const analysis = aggregateTopics(topicExtractions, {
    sessionsTotal: fixtureSessions.length,
    ordinalOf,
  });

  return (
    <div className="mx-auto max-w-4xl p-8">
      <Link
        href="/sessions"
        className="mb-4 inline-block text-xs text-neutral-400 hover:text-neutral-200"
      >
        ← All sessions
      </Link>

      <h1 className="mb-1 text-2xl font-semibold tracking-tight">
        Session analysis
      </h1>
      <p className="mb-8 max-w-prose text-sm text-neutral-400">
        A first pass at seeing the shape of the work: the topics that keep
        coming up, and the session-by-session measures. Topic extraction is
        early scaffolding — one real transcript so far.
      </p>

      {/* The before/after measure first — it's the actual answer to "does
          talking help", not a dropdown option buried at the bottom. */}
      <section
        className="mb-10 rounded-lg border border-neutral-800 bg-neutral-950 p-4"
        aria-labelledby="dash-h"
      >
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-3">
          <h2
            id="dash-h"
            className="text-[11px] font-semibold uppercase tracking-widest text-neutral-400"
          >
            {metric.label}
          </h2>

          <form method="GET" className="flex items-center gap-2">
            <label htmlFor="metric" className="sr-only">
              Choose a metric to chart
            </label>
            <select
              id="metric"
              name="metric"
              defaultValue={metric.id}
              className="rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-[12px] text-neutral-200"
            >
              {METRICS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="rounded border border-neutral-700 px-2 py-1 text-[12px] text-neutral-300 hover:border-neutral-500"
            >
              Show
            </button>
          </form>
        </div>

        <p className="mb-3 max-w-prose text-[12px] leading-relaxed text-neutral-400">
          {metric.description}
        </p>

        <MetricChart metric={metric} points={points} />

        <details className="mt-3">
          <summary className="cursor-pointer text-[11px] text-neutral-400 hover:text-neutral-300">
            Show the numbers
          </summary>
          <table className="mt-2 text-[12px] text-neutral-300">
            <caption className="sr-only">
              {metric.label} for every session, including sessions with no value
              recorded
            </caption>
            <thead>
              <tr className="text-neutral-400">
                <th className="pr-4 text-left font-normal">Session</th>
                <th className="pr-4 text-left font-normal">{metric.label}</th>
                {points.some((p) => p.note) && (
                  <th className="text-left font-normal">Note</th>
                )}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {points.map((p) => (
                <tr key={p.x}>
                  <td className="pr-4">{p.label}</td>
                  <td className="pr-4">
                    {p.y === null ? (
                      <span className="text-neutral-500">
                        <span aria-hidden="true">—</span>
                        <span className="sr-only">not recorded</span>
                      </span>
                    ) : (
                      metric.formatValue(p.y)
                    )}
                  </td>
                  {points.some((q) => q.note) && (
                    <td className="text-neutral-400">{p.note ?? ""}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </section>

      {/* Open threads first: the commitment nobody looks at again is the one
          that quietly stops being real. Oldest at the top, deliberately. */}
      <section aria-labelledby="threads-h" className="mb-10">
        <h2
          id="threads-h"
          className="mb-1 text-[11px] font-semibold uppercase tracking-widest text-neutral-400"
        >
          Open threads
        </h2>
        <p className="mb-4 max-w-prose text-xs text-neutral-400">
          What sessions have raised, oldest first — and what has happened since.
        </p>
        {threads.length === 0 ? (
          <p className="text-sm text-neutral-400">
            No session has raised an issue that became a goal.
          </p>
        ) : (
          <>
            <ThreadList threads={threads} showSession />
            <p className="mt-3 max-w-prose text-xs text-neutral-400">
              {neverLogged} of {threads.length} goals raised in sessions have had
              nothing logged against them since they were created.
            </p>
            {orphanGoalCount > 0 && (
              <p className="mt-1 max-w-prose text-xs text-neutral-400">
                {orphanGoalCount} goals were created outside a session and are
                not shown here.
              </p>
            )}
          </>
        )}
      </section>

      {/* Which approaches the work has actually used, across everything made. */}
      <ApproachesUsed artefacts={snap.artefacts} scope="all sessions" />

      {/* Kept, but marked plainly inactive: no session anyone has actually
          recorded has ever run through a topic extraction — this is
          sample data standing in for a pipeline that doesn't exist yet,
          not a picture of anything you've said. */}
      <section aria-labelledby="topics-h" className="mb-10">
        <h2
          id="topics-h"
          className="mb-4 text-[11px] font-semibold uppercase tracking-widest text-neutral-400"
        >
          Topics across sessions{" "}
          <span className="lowercase tracking-normal text-neutral-400">
            — sample data, not yet run on your sessions
          </span>
        </h2>
        <p className="mt-2 mb-3 max-w-prose text-xs text-neutral-400">
          {unanalysedSentence(analysis) ||
            "No topic extraction has run on any session you've recorded. What's shown below is sample data, illustrating what this section will look like once it does."}
        </p>
        <ChalkTopicMap analysis={analysis} />
      </section>
    </div>
  );
}
