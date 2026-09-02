import type { ChartKind, MetricDef, MetricPoint } from "@/lib/session-metrics";
import { summariseSeries } from "@/lib/session-metrics";

/**
 * One server-rendered SVG component, six chart kinds.
 *
 * WHY NO CHARTING LIBRARY:
 * Recharts/Nivo/visx are all client components — importing one would push this
 * route's JS from ~460KB to well over 700KB and move rendering into the
 * browser for data that never changes after render. Hand-rolled SVG on the
 * server ships zero JS. The cost is that we write the axis maths ourselves,
 * which for these six shapes is about forty lines.
 *
 * HONESTY RULES BAKED IN (each is asserted by a gate):
 *  - a null y is a GAP, never a zero and never interpolated
 *  - n and the missing count are always stated
 *  - the aria-label carries the real values, so the chart is not colour-only
 *  - small-n gets a caption instead of an implied trend
 */
export function MetricChart({
  metric,
  points,
}: {
  metric: MetricDef;
  points: MetricPoint[];
}) {
  const stats = summariseSeries(points);
  const known = points.filter((p) => p.y !== null);

  if (known.length === 0) {
    return (
      <Empty>
        Nothing recorded for {metric.label.toLowerCase()} yet.
      </Empty>
    );
  }

  const w = 640;
  const h = 150;
  const padL = 34;
  const padR = 10;
  const padT = 14;
  const padB = 26;

  const values = known.map((p) => p.y as number);
  const yMax = metric.yMax ?? (Math.max(...values) * 1.15 || 1);
  const yMin = Math.min(0, ...values);

  const innerW = w - padL - padR;
  const innerH = h - padT - padB;
  const step = points.length > 1 ? innerW / (points.length - 1) : 0;
  const bandW = points.length > 0 ? innerW / points.length : innerW;

  const px = (i: number) => padL + (points.length > 1 ? i * step : innerW / 2);
  const bx = (i: number) => padL + i * bandW;
  const py = (v: number) =>
    padT + innerH - ((v - yMin) / (yMax - yMin || 1)) * innerH;

  return (
    <figure className="m-0">
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full"
        role="img"
        aria-label={metric.ariaSummary(points)}
      >
        {/* baseline + midline: unlabelled, neutral, explicitly not a target */}
        <line
          x1={padL} x2={w - padR} y1={py(yMin)} y2={py(yMin)}
          className="stroke-neutral-700"
        />
        <line
          x1={padL} x2={w - padR}
          y1={py((yMax + yMin) / 2)} y2={py((yMax + yMin) / 2)}
          className="stroke-neutral-800" strokeDasharray="2 4"
        />
        <text x={4} y={py(yMax) + 4} className="fill-neutral-400 text-[9px] tabular-nums">
          {Math.round(yMax)}
        </text>
        <text x={4} y={py(yMin) + 4} className="fill-neutral-400 text-[9px] tabular-nums">
          {Math.round(yMin)}
        </text>

        <Series
          kind={metric.chart}
          points={points}
          px={px} bx={bx} py={py} bandW={bandW}
          baseline={py(yMin)}
        />

        {/* x labels: thinned so they never collide */}
        {points.map((p, i) =>
          points.length <= 8 || i % Math.ceil(points.length / 8) === 0 ? (
            <text
              key={`x${p.x}`}
              x={metric.chart === "bar" ? bx(i) + bandW / 2 : px(i)}
              y={h - 8}
              textAnchor="middle"
              className="fill-neutral-400 text-[9px]"
            >
              {p.label}
            </text>
          ) : null,
        )}
      </svg>

      <figcaption className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-neutral-400">
        <span>n = {stats.n - stats.missing} of {stats.n}</span>
        {stats.missing > 0 && (
          <span className="text-amber-600/90">
            {stats.missing} not recorded — shown as gaps, not zero
          </span>
        )}
        {stats.mean !== null && (
          <span className="tabular-nums">
            mean {metric.formatValue(stats.mean)}
          </span>
        )}
        {stats.min !== null && stats.max !== null && (
          <span className="tabular-nums">
            range {metric.formatValue(stats.min)}–{metric.formatValue(stats.max)}
          </span>
        )}
        {/*
          Small-n honesty. Three points is not a trend, and drawing a confident
          line over them implies one. Say so instead of letting the shape lie.
        */}
        {known.length < 4 && (
          <span className="italic">
            too few points to read as a trend
          </span>
        )}
      </figcaption>
    </figure>
  );
}

function Series({
  kind,
  points,
  px,
  bx,
  py,
  bandW,
  baseline,
}: {
  kind: ChartKind;
  points: MetricPoint[];
  px: (i: number) => number;
  bx: (i: number) => number;
  py: (v: number) => number;
  bandW: number;
  baseline: number;
}) {
  switch (kind) {
    /**
     * LINE — a continuous quantity measured repeatedly. Connecting points
     * asserts "these are the same thing changing over time", which is true for
     * mood and false for, say, session length.
     *
     * Gaps break the path rather than bridging it: interpolating across a
     * missing session would draw data that does not exist.
     */
    case "line": {
      const runs: MetricPoint[][] = [];
      let run: MetricPoint[] = [];
      points.forEach((p, i) => {
        if (p.y === null) {
          if (run.length) runs.push(run);
          run = [];
        } else {
          run.push({ ...p, x: i });
        }
      });
      if (run.length) runs.push(run);

      return (
        <>
          {/*
            n = 2 rule. A line through two points asserts a trajectory, and two
            observations cannot support one. The caption saying "too few points"
            does not undo it — the shape makes the claim before the text is read,
            and the shape is what people remember.

            So below 3 known points we draw the dots and suppress the path. The
            values are still shown; only the unearned assertion is withheld.
          */}
          {runs
            .filter((r) => r.length >= 3)
            .map((r, ri) => (
              <path
                key={ri}
                d={r
                  .map((p, i) => `${i ? "L" : "M"}${px(p.x)},${py(p.y as number)}`)
                  .join(" ")}
                fill="none"
                className="stroke-amber-600"
                strokeWidth={1.5}
              />
            ))}
          {points.map((p, i) =>
            p.y === null ? null : (
              <circle key={i} cx={px(i)} cy={py(p.y)} r={3} className="fill-amber-500" />
            ),
          )}
        </>
      );
    }

    /**
     * STEP — a value that holds constant then jumps. Days-between-sessions is
     * not a smooth ramp; it is one state until the next session changes it.
     */
    case "step": {
      const known = points.map((p, i) => ({ ...p, i })).filter((p) => p.y !== null);
      const d = known
        .map((p, idx) =>
          idx === 0
            ? `M${px(p.i)},${py(p.y as number)}`
            : `L${px(p.i)},${py(known[idx - 1].y as number)} L${px(p.i)},${py(p.y as number)}`,
        )
        .join(" ");
      return (
        <>
          <path d={d} fill="none" className="stroke-sky-500" strokeWidth={1.5} />
          {known.map((p) => (
            <circle key={p.i} cx={px(p.i)} cy={py(p.y as number)} r={2.5} className="fill-sky-400" />
          ))}
        </>
      );
    }

    /**
     * DOT — magnitude without implying order or continuity.
     */
    case "dot":
      return (
        <>
          {points.map((p, i) =>
            p.y === null ? null : (
              <circle key={i} cx={px(i)} cy={py(p.y)} r={4} className="fill-emerald-500" />
            ),
          )}
        </>
      );

    /**
     * BAR / STACKED-BAR / CALENDAR — discrete magnitudes per session. Bars
     * encode value as length from a common baseline, which Cleveland & McGill
     * rank as one of the most accurately-read encodings. Crucially a MISSING
     * bar is visibly absent, whereas a missing line point is easy to miss.
     */
    default:
      return (
        <>
          {points.map((p, i) => {
            if (p.y === null) {
              // an explicit "no data" tick, so absence is visible not silent
              return (
                <line
                  key={i}
                  x1={bx(i) + bandW / 2}
                  x2={bx(i) + bandW / 2}
                  y1={baseline}
                  y2={baseline - 4}
                  className="stroke-neutral-600"
                  strokeDasharray="1 2"
                />
              );
            }
            const top = py(p.y);
            return (
              <rect
                key={i}
                x={bx(i) + bandW * 0.18}
                y={top}
                width={bandW * 0.64}
                height={Math.max(1, baseline - top)}
                rx={1.5}
                className="fill-amber-600"
              />
            );
          })}
        </>
      );
  }
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-[150px] items-center justify-center rounded border border-dashed border-neutral-800 text-sm text-neutral-400">
      {children}
    </div>
  );
}
