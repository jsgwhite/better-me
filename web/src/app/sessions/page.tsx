import Link from "next/link";
import { sessions, artefactsForSession } from "@/lib/cbt-fixtures";
import { METRICS, getMetric } from "@/lib/session-metrics";
import { MetricChart } from "@/components/metric-chart";

/**
 * /sessions — the list of past CBT sessions, with a multi-metric dashboard.
 *
 * WHY THE DROPDOWN IS A <form>, NOT A CLIENT COMPONENT:
 * The selected metric lives in the URL (?metric=duration). That means this
 * whole route stays a server component and ships zero JavaScript for the
 * dashboard — the chart is computed and rendered on the server, and changing
 * metric is a normal navigation.
 *
 * The trade-off is a round trip per change instead of an instant client swap.
 * For six metrics over a handful of sessions that is the right call: the state
 * is shareable and bookmarkable, back/forward work, and it degrades without JS.
 * If this ever needed cross-filtering or brushing, a client island would win.
 */
export default async function SessionsPage({
  searchParams,
}: {
  searchParams: Promise<{ metric?: string }>;
}) {
  const { metric: requested } = await searchParams;
  const metric = getMetric(requested ?? "") ?? METRICS[0];
  const points = metric.extract([...sessions]);

  const ordered = [...sessions].sort((a, b) => b.ordinal - a.ordinal);

  return (
    <div className="mx-auto max-w-4xl p-8">
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Sessions</h1>
      <p className="mb-7 max-w-prose text-sm text-neutral-400">
        Sleep anxiety · CBT · {sessions.length} sessions since{" "}
        {sessions[0]?.date.slice(0, 10)}
      </p>

      <section
        className="mb-8 rounded-lg border border-neutral-800 bg-neutral-950 p-4"
        aria-labelledby="dash-h"
      >
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-3">
          <h2
            id="dash-h"
            className="text-[11px] font-semibold uppercase tracking-widest text-neutral-400"
          >
            {metric.label}
          </h2>

          {/*
            No-JS metric switcher. GET form -> ?metric=… -> server re-renders.
            The submit button is the no-JS fallback; with JS the change event
            is not needed because each option is also a plain link below.
          */}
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
                  {/*
                    An em dash, never a zero. "Not recorded" and "zero" are
                    different facts and only one of them is ours to assert.
                  */}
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

      <div className="mb-4 flex justify-end">
        <Link
          href="/sessions/new"
          className="rounded border border-amber-800 bg-amber-950/40 px-3 py-1.5 text-[13px] text-amber-200 hover:border-amber-600"
        >
          Start a new session
        </Link>
      </div>

      <ul className="space-y-3">
        {ordered.map((s) => {
          const n = artefactsForSession(s.id).length;
          return (
            <li key={s.id}>
              <Link
                href={`/sessions/${s.id}`}
                className="block rounded-lg border border-neutral-800 bg-neutral-950 p-4 transition-colors hover:border-neutral-700"
              >
                <div className="flex items-baseline gap-3">
                  <h2 className="text-[15px] font-medium">Session {s.ordinal}</h2>
                  <span className="text-xs text-neutral-400">
                    {s.date.slice(0, 10)}
                  </span>
                  {s.status === "in_progress" && (
                    <span className="rounded border border-amber-800 bg-amber-950/40 px-1.5 py-0.5 text-[10px] text-amber-300">
                      in progress
                    </span>
                  )}
                  {s.transcriptStatus !== "none" && (
                    <span
                      title={
                        s.transcriptStatus === "transcribed"
                          ? "Audio was transcribed on this device"
                          : "Audio recorded, not yet transcribed"
                      }
                      className="ml-auto text-[10px] uppercase tracking-widest text-neutral-400"
                    >
                      {s.transcriptStatus === "transcribed"
                        ? "◉ transcript"
                        : "◉ audio"}
                    </span>
                  )}
                </div>

                {s.summary && (
                  <p className="mt-2 line-clamp-2 max-w-prose text-[13px] leading-relaxed text-neutral-400">
                    {s.summary}
                  </p>
                )}

                <div className="mt-3 flex items-center gap-4 text-[11px] text-neutral-400">
                  <span>
                    {n} artefact{n === 1 ? "" : "s"}
                  </span>
                  {s.moodBefore !== null && s.moodAfter !== null && (
                    <span className="tabular-nums">
                      mood {s.moodBefore} → {s.moodAfter}
                    </span>
                  )}
                  {s.agenda.length > 0 && (
                    <span>{s.agenda.length} agenda items</span>
                  )}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
