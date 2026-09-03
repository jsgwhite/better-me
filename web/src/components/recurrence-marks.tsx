/**
 * Recurrence marks for one topic (docs/UI-HOME.md §2).
 *
 * One mark per session ordinal 1..N, filled where the topic appeared. The marks
 * are joined into a line ONLY when `canDrawRecurrenceLine(topic)` is true (3+
 * appearances) — the same rule `metric-chart.tsx` uses to withhold a line
 * through two points.
 *
 * Server component. Inline SVG, no library, no client JS — the `/goals`
 * sparkline approach. This is not a calendar: the cells are sessions that have
 * happened, a closed denominator, so unfilled marks read as "did not come up",
 * not "not yet". Filled and unfilled share a hue for that reason.
 */

import { canDrawRecurrenceLine, type AggregatedTopic } from "@/lib/topic-analysis";

export function RecurrenceMarks({
  topic,
  sessionsTotal,
}: {
  topic: AggregatedTopic;
  sessionsTotal: number;
}) {
  const n = Math.max(sessionsTotal, topic.lastSeenOrdinal);
  const appeared = new Set(topic.sessionOrdinals);
  const drawLine = canDrawRecurrenceLine(topic);

  const gap = 14;
  const r = 3.5;
  const pad = r + 1;
  const width = pad * 2 + gap * (n - 1);
  const height = pad * 2;
  const cy = height / 2;
  const cx = (i: number) => pad + i * gap;

  const filledXs = topic.sessionOrdinals.map((o) => cx(o - 1));
  const label = `"${topic.label}" appeared in ${
    topic.sessionCount
  } of ${n} sessions: ${topic.sessionOrdinals.join(", ")}`;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
      className="shrink-0 text-neutral-500"
    >
      {drawLine && filledXs.length >= 2 && (
        <line
          x1={filledXs[0]}
          x2={filledXs[filledXs.length - 1]}
          y1={cy}
          y2={cy}
          stroke="currentColor"
          strokeWidth={1}
        />
      )}
      {Array.from({ length: n }, (_, i) => {
        const on = appeared.has(i + 1);
        return (
          <circle
            key={i}
            cx={cx(i)}
            cy={cy}
            r={r}
            fill={on ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth={1}
            opacity={on ? 1 : 0.45}
          />
        );
      })}
    </svg>
  );
}
