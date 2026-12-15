/**
 * PiemRadar — the daily reading as a radar chart (#92).
 *
 * Rings 0 to 10, one labelled spoke per area in its own colour, the chosen
 * day's reading as the filled shape and, when there is one, the previous
 * reading as a dashed outline. The geometry and its honesty rule (a missing
 * area is absent, never zero) live in lib/radar.ts.
 *
 * Not a score: the shape is the person's own 1-10 values drawn on a circle.
 * Nothing is summed, averaged or graded, and no area is blended with another.
 *
 * Accessible: the SVG is decorative to assistive tech (aria-hidden) and the
 * same numbers follow it as a real table. The one animation, the shape
 * growing in, runs only under `motion-safe:`.
 *
 * Server component: inline SVG, no client JS.
 */
import type { Area } from "@/lib/piem";
import { radarShape, ringPoints, spokeEnd, type RadarFrame } from "@/lib/radar";

/** Wider than tall: the side labels ("Intellectual") need the room. */
const WIDTH = 480;
const HEIGHT = 340;
const FRAME: RadarFrame = { cx: WIDTH / 2, cy: HEIGHT / 2, radius: 120 };
const LABEL_GAP = 20;

export function PiemRadar({
  areas,
  values,
  dayLabel,
  previous,
}: {
  areas: Area[];
  /** one value per area, same order; null = no reading */
  values: (number | null)[];
  /** "today" or a date, for the caption and table */
  dayLabel: string;
  /** the last earlier reading, if any */
  previous: { label: string; values: (number | null)[] } | null;
}) {
  const count = areas.length;
  if (count < 3) {
    // A radar needs at least three spokes to enclose anything. Fewer areas
    // read just as well in the table alone.
    return (
      <ReadingTable
        areas={areas}
        values={values}
        dayLabel={dayLabel}
        previous={previous}
        standalone
      />
    );
  }

  const now = radarShape(values, FRAME);
  const before = previous ? radarShape(previous.values, FRAME) : null;
  const anyNow = values.some((v) => v !== null);

  // The caption only names what is actually drawn. A shape needs two
  // neighbouring areas with values; otherwise there are dots only (or, for
  // the previous reading, nothing), and the caption says so.
  // With no reading for the day the dashed outline of the previous reading
  // may still be drawn, so "nothing to draw" is said only when it is not.
  const nowLine = !anyNow
    ? before?.outline
      ? `No reading for ${dayLabel} yet.`
      : `No reading for ${dayLabel} yet, so there is nothing to draw.`
    : now.fill
      ? `Filled: the reading for ${dayLabel}.`
      : `Dots: the reading for ${dayLabel}. Too few neighbouring areas have a value to draw a shape.`;
  const beforeLine =
    previous && before?.outline
      ? ` Dashed: the reading for ${previous.label}.`
      : previous
        ? ` The reading for ${previous.label} has too few neighbouring areas to outline; it is in the table.`
        : "";

  return (
    <div className="space-y-3">
      <figure className="space-y-3">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          width={WIDTH}
          height={HEIGHT}
          className="mx-auto block max-w-full"
          aria-hidden="true"
          data-testid="piem-radar"
        >
          {/* rings 1..10, every fifth a little stronger */}
          {Array.from({ length: 10 }, (_, i) => i + 1).map((level) => (
            <polygon
              key={level}
              points={ringPoints(level, count, FRAME)}
              fill="none"
              stroke={level % 5 === 0 ? "#404040" : "#262626"}
              strokeWidth={1}
            />
          ))}
          {/* ring scale along the first spoke */}
          {[5, 10].map((level) => (
            <text
              key={level}
              x={FRAME.cx + 4}
              y={FRAME.cy - (level / 10) * FRAME.radius + 10}
              fontSize={9}
              fill="#737373"
            >
              {level}
            </text>
          ))}
          {/* spokes, in each area's colour */}
          {areas.map((a, i) => {
            const end = spokeEnd(i, count, FRAME);
            return (
              <line
                key={a.id}
                x1={FRAME.cx}
                y1={FRAME.cy}
                x2={end.x}
                y2={end.y}
                stroke={a.colour}
                strokeOpacity={0.45}
                strokeWidth={1}
              />
            );
          })}

          {/* previous reading: outline only */}
          {before && before.outline && (
            <path
              d={before.outline}
              fill="none"
              stroke="#a3a3a3"
              strokeWidth={1.5}
              strokeDasharray="4 4"
              data-testid="piem-radar-previous"
            />
          )}

          {/* this reading: filled shape, then a dot per area with a value */}
          <g
            style={{ transformOrigin: `${FRAME.cx}px ${FRAME.cy}px` }}
            className="motion-safe:animate-[radar-in_400ms_ease-out]"
            data-testid="piem-radar-shape"
          >
            {now.fill && (
              <path
                d={now.fill}
                fill="#f5f5f5"
                fillOpacity={0.14}
                stroke="none"
              />
            )}
            {now.outline && (
              <path
                d={now.outline}
                fill="none"
                stroke="#e5e5e5"
                strokeWidth={2}
                strokeLinejoin="round"
                data-testid="piem-radar-current"
              />
            )}
            {now.points.map((p, i) =>
              p ? (
                <circle
                  key={areas[i].id}
                  cx={p.x}
                  cy={p.y}
                  r={4}
                  fill={areas[i].colour}
                />
              ) : null,
            )}
          </g>

          {/* spoke labels; an area with no reading says so on its spoke */}
          {areas.map((a, i) => {
            const end = spokeEnd(i, count, FRAME);
            const dx = end.x - FRAME.cx;
            const dy = end.y - FRAME.cy;
            const len = Math.hypot(dx, dy) || 1;
            const x = end.x + (dx / len) * LABEL_GAP;
            const y = end.y + (dy / len) * LABEL_GAP;
            const anchor =
              Math.abs(dx) < 1 ? "middle" : dx > 0 ? "start" : "end";
            const missing = values[i] === null;
            const lx = anchor === "start" ? x - 12 : anchor === "end" ? x + 12 : x;
            // On a spoke pointing up, "no reading" goes above the name: below
            // it, it would sit on the outer ring by the "10" scale label.
            const up = dy < -1;
            return (
              <text
                key={a.id}
                x={lx}
                y={y + 4}
                textAnchor={anchor}
                fontSize={12}
                fill={a.colour}
              >
                {missing && up && (
                  <tspan x={lx} dy={-14} fontSize={10} fill="#a3a3a3">
                    no reading
                  </tspan>
                )}
                <tspan x={lx} dy={missing && up ? 14 : 0}>
                  {a.name}
                </tspan>
                {missing && !up && (
                  <tspan x={lx} dy={14} fontSize={10} fill="#a3a3a3">
                    no reading
                  </tspan>
                )}
              </text>
            );
          })}
        </svg>
        <figcaption className="text-center text-xs text-neutral-400">
          {nowLine}
          {beforeLine} Each ring is one step from 0 at the centre to 10 at the
          edge.
        </figcaption>
      </figure>
      <ReadingTable
        areas={areas}
        values={values}
        dayLabel={dayLabel}
        previous={previous}
      />
    </div>
  );
}

/** The radar's text equivalent: the same numbers, as a table. */
function ReadingTable({
  areas,
  values,
  dayLabel,
  previous,
  standalone = false,
}: {
  areas: Area[];
  values: (number | null)[];
  dayLabel: string;
  previous: { label: string; values: (number | null)[] } | null;
  /** shown instead of a radar (fewer than three areas), so not "the same" */
  standalone?: boolean;
}) {
  return (
    <div className="text-xs text-neutral-400">
      <table className="mx-auto w-full max-w-sm border-collapse text-left">
        <caption className="mb-1 text-left text-neutral-400">
          {standalone
            ? "The reading as a table, 1 to 10"
            : "The same reading as a table, 1 to 10"}
        </caption>
        <thead>
          <tr className="border-b border-neutral-800">
            <th scope="col" className="py-1 pr-4 font-medium">
              Area
            </th>
            <th scope="col" className="py-1 pr-4 font-medium">
              {capitalise(dayLabel)}
            </th>
            {previous && (
              <th scope="col" className="py-1 font-medium">
                {capitalise(previous.label)}
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {areas.map((a, i) => (
            <tr key={a.id} className="border-b border-neutral-900">
              <th
                scope="row"
                className="py-1 pr-4 font-normal text-neutral-300"
              >
                {a.name}
              </th>
              <td className="py-1 pr-4 text-neutral-100">
                {values[i] ?? "no reading"}
              </td>
              {previous && (
                <td className="py-1 text-neutral-300">
                  {previous.values[i] ?? "no reading"}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
