/**
 * A metric's recent shape, as inline SVG. Server component — no charting
 * library, no client JS.
 *
 * Lifted out of `app/goals/page.tsx` so the artefacts calendar's hover card can
 * use the same one (docs/UI-ARTEFACTS.md §3.3). Behaviour on `/goals` is
 * unchanged: same 30-day window, same band/target marks, same refusal to draw
 * a line through fewer than two points.
 *
 * Honesty rules kept from the original:
 *  - fewer than 2 logged points renders nothing at all, never a flat line
 *  - the target line and the band are context, drawn in neutral/greyed tones,
 *    never a pass/fail colour
 *  - the aria-label carries the actual values, not just the metric name
 */

import type { Entry, Metric } from "@/lib/measurements";

export function Sparkline({
  metric,
  entries,
  days = 30,
  endOn,
  width = 132,
  height = 34,
}: {
  metric: Metric;
  entries: Entry[];
  /** window length in days, ending at `endOn` (or at the latest entry) */
  days?: number;
  /** ISO day the window ends on; omitted means "whatever the data ends on" */
  endOn?: string;
  width?: number;
  height?: number;
}) {
  let pts = entries
    .filter(
      (e) =>
        e.metricId === metric.id && e.state === "logged" && e.value !== undefined,
    )
    .sort((a, b) => a.observedOn.localeCompare(b.observedOn));

  if (endOn) {
    const end = Date.parse(endOn + "T00:00:00Z");
    const start = end - (days - 1) * 86_400_000;
    pts = pts.filter((e) => {
      const t = Date.parse(e.observedOn + "T00:00:00Z");
      return t >= start && t <= end;
    });
  } else {
    pts = pts.slice(-days);
  }

  // Two points is the floor for a line. One point is a dot, and a dot drawn as
  // a trend is a lie — so nothing is drawn at all.
  if (pts.length < 2) return null;

  const vals = pts.map((p) => p.value!);
  const refs = [metric.target, metric.bandLow, metric.bandHigh].filter(
    (n): n is number => n !== undefined,
  );
  const lo = Math.min(...vals, ...refs);
  const hi = Math.max(...vals, ...refs);
  const span = hi - lo || 1;
  const x = (i: number) => (i / (pts.length - 1)) * width;
  const y = (v: number) => height - ((v - lo) / span) * height;

  const d = pts
    .map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value!).toFixed(1)}`)
    .join(" ");

  const label =
    `${metric.name}, ${pts.length} logged day${pts.length === 1 ? "" : "s"}: ` +
    vals.join(", ") +
    (metric.unit ? ` ${metric.unit}` : "");

  return (
    <svg
      width={width}
      height={height}
      className="shrink-0 overflow-visible"
      role="img"
      aria-label={label}
    >
      {metric.bandLow !== undefined && metric.bandHigh !== undefined && (
        <rect
          x={0}
          width={width}
          y={y(metric.bandHigh)}
          height={Math.max(1, y(metric.bandLow) - y(metric.bandHigh))}
          className="fill-emerald-900/25"
        />
      )}
      {metric.target !== undefined && (
        <line
          x1={0}
          x2={width}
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
