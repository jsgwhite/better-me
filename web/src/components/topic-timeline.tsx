import { formatTimestamp } from "@/lib/transcription";

/**
 * Where each topic first came up, along the session's own length.
 *
 * A placement of facts, not a reading of them: every tick is a recorded
 * `firstMentionMs` and the axis is the session's real duration. It says nothing
 * about what any of it meant, and the order along the axis is just time — not
 * importance.
 *
 * Server-rendered SVG, so it ships no JavaScript. The numbers behind the
 * drawing are always available underneath, per the house rule that a chart must
 * offer its own data.
 */
export interface TimelineTopic {
  label: string;
  firstMentionMs: number;
  quote?: string;
}

const W = 680;
const H = 92;
const PAD = 28;

export function TopicTimeline({
  topics,
  durationMs,
}: {
  topics: TimelineTopic[];
  /** the session's real length, from the last transcript segment */
  durationMs: number;
}) {
  if (topics.length === 0 || durationMs <= 0) return null;

  const ordered = [...topics].sort((a, b) => a.firstMentionMs - b.firstMentionMs);
  const x = (ms: number) =>
    PAD + (Math.min(Math.max(ms, 0), durationMs) / durationMs) * (W - PAD * 2);

  const label =
    `When each topic first came up, across ${formatTimestamp(durationMs)} ` +
    `of session: ` +
    ordered
      .map((t) => `${t.label} at ${formatTimestamp(t.firstMentionMs)}`)
      .join("; ");

  return (
    <div>
      <div className="overflow-x-auto">
        <svg
          role="img"
          aria-label={label}
          viewBox={`0 0 ${W} ${H}`}
          className="w-full min-w-[420px]"
        >
          {/* the axis: the session's own length, nothing normalised */}
          <line
            x1={PAD} y1={H - 30} x2={W - PAD} y2={H - 30}
            stroke="currentColor" className="text-neutral-700" strokeWidth={1}
          />
          <text x={PAD} y={H - 12} className="fill-neutral-500" fontSize={10}>
            0:00
          </text>
          <text
            x={W - PAD} y={H - 12} textAnchor="end"
            className="fill-neutral-500" fontSize={10}
          >
            {formatTimestamp(durationMs)}
          </text>

          {ordered.map((t, i) => {
            const cx = x(t.firstMentionMs);
            // stagger the labels so close mentions stay readable
            const row = i % 2;
            return (
              <g key={`${t.label}-${t.firstMentionMs}`}>
                <line
                  x1={cx} y1={H - 30} x2={cx} y2={H - 38 - row * 14}
                  stroke="currentColor" className="text-amber-700" strokeWidth={1}
                />
                <circle cx={cx} cy={H - 30} r={2.5} className="fill-amber-600" />
                <text
                  x={cx} y={H - 42 - row * 14} textAnchor="middle"
                  className="fill-neutral-300" fontSize={10}
                >
                  {t.label.length > 22 ? `${t.label.slice(0, 21)}…` : t.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <details className="mt-2">
        <summary className="cursor-pointer text-[12px] text-neutral-400 hover:text-neutral-200">
          Show the numbers
        </summary>
        <table className="mt-2 w-full text-left text-[12px]">
          <thead>
            <tr className="text-neutral-400">
              <th scope="col" className="py-1 pr-4 font-normal">Topic</th>
              <th scope="col" className="py-1 pr-4 font-normal">First mentioned</th>
            </tr>
          </thead>
          <tbody>
            {ordered.map((t) => (
              <tr key={`${t.label}-row`} className="border-t border-neutral-900">
                <td className="py-1 pr-4 text-neutral-200">{t.label}</td>
                <td className="py-1 pr-4 tabular-nums text-neutral-300">
                  {formatTimestamp(t.firstMentionMs)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
