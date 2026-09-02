import Link from "next/link";
import { sessions, artefactsForSession } from "@/lib/cbt-fixtures";

/**
 * /sessions — the list of past CBT sessions.
 *
 * Server component: this is the "retrieving past sessions" half of Phase 2.
 * The mood sparkline is server-rendered SVG, so the route ships no chart JS.
 */
export default function SessionsPage() {
  const ordered = [...sessions].sort((a, b) => b.ordinal - a.ordinal);
  const rated = [...sessions]
    .sort((a, b) => a.ordinal - b.ordinal)
    .filter((s) => s.moodAfter !== null);

  return (
    <div className="mx-auto max-w-4xl p-8">
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Sessions</h1>
      <p className="mb-7 max-w-prose text-sm text-neutral-400">
        Sleep anxiety · CBT · {sessions.length} sessions since{" "}
        {sessions[0]?.date.slice(0, 10)}
      </p>

      {rated.length >= 2 && (
        <section className="mb-8 rounded-lg border border-neutral-800 bg-neutral-950 p-4">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
              Mood at end of session
            </h2>
            {/* n is always stated: a trend over 5 points is not a trend */}
            <span className="text-[11px] text-neutral-400">
              n = {rated.length} of {sessions.length}
            </span>
          </div>
          <MoodLine
            points={rated.map((s) => ({
              x: s.ordinal,
              y: s.moodAfter as number,
            }))}
          />
          <details className="mt-3">
            <summary className="cursor-pointer text-[11px] text-neutral-400 hover:text-neutral-300">
              Show the numbers
            </summary>
            <table className="mt-2 text-[12px] text-neutral-300">
              <thead>
                <tr className="text-neutral-400">
                  <th className="pr-4 text-left font-normal">Session</th>
                  <th className="pr-4 text-left font-normal">Start</th>
                  <th className="text-left font-normal">End</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {sessions.map((s) => (
                  <tr key={s.id}>
                    <td className="pr-4">{s.ordinal}</td>
                    <td className="pr-4">{s.moodBefore ?? "—"}</td>
                    <td>{s.moodAfter ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </section>
      )}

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
                  <h2 className="text-[15px] font-medium">
                    Session {s.ordinal}
                  </h2>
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
                      {s.transcriptStatus === "transcribed" ? "◉ transcript" : "◉ audio"}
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
                  {s.agenda.length > 0 && <span>{s.agenda.length} agenda items</span>}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Server-rendered SVG line. No charting library, no client JS.
 *
 * Deliberate choices:
 *  - gaps are gaps; unrated sessions are simply absent rather than interpolated
 *  - the midpoint reference line is unlabelled and neutral — it is not a target
 *  - every point has a visible marker, so the shape does not depend on colour
 */
function MoodLine({ points }: { points: { x: number; y: number }[] }) {
  const w = 560;
  const h = 90;
  const pad = 6;
  const xs = points.map((p) => p.x);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const px = (x: number) =>
    pad + ((x - minX) / Math.max(1, maxX - minX)) * (w - pad * 2);
  const py = (y: number) => h - pad - (y / 10) * (h - pad * 2);

  const d = points
    .map((p, i) => `${i ? "L" : "M"}${px(p.x).toFixed(1)},${py(p.y).toFixed(1)}`)
    .join(" ");

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="w-full"
      role="img"
      aria-label={`Mood at end of session, ${points
        .map((p) => `session ${p.x}: ${p.y} out of 10`)
        .join("; ")}`}
    >
      <line
        x1={pad}
        x2={w - pad}
        y1={py(5)}
        y2={py(5)}
        className="stroke-neutral-800"
        strokeDasharray="2 4"
      />
      <path d={d} fill="none" className="stroke-amber-600" strokeWidth={1.5} />
      {points.map((p) => (
        <circle
          key={p.x}
          cx={px(p.x)}
          cy={py(p.y)}
          r={3}
          className="fill-amber-500"
        />
      ))}
      {points.map((p) => (
        <text
          key={`t${p.x}`}
          x={px(p.x)}
          y={py(p.y) - 8}
          textAnchor="middle"
          className="fill-neutral-400 text-[9px] tabular-nums"
        >
          {p.y}
        </text>
      ))}
    </svg>
  );
}
