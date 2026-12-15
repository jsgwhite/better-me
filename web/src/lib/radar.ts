/**
 * Radar geometry for the daily reading (#92).
 *
 * One spoke per area, rings 0 to 10, a value plotted as a distance from the
 * centre. Pure module: no React, no store.
 *
 * The honesty rule this file exists for: an area with no reading is ABSENT,
 * never zero. A zero would pull the shape into the centre and claim a reading
 * the person never gave. So:
 *
 *  - a missing value has no point at all (`null`)
 *  - the outline only joins two NEIGHBOURING spokes that both have a value;
 *    it never draws a line across a missing spoke, because a line between
 *    spokes 1 and 3 would cross spoke 2 at some radius and imply a value there
 *  - the fill is the wedges (centre, a, b) for those same neighbouring pairs.
 *    With every area present the wedges add up to the full polygon; with some
 *    missing, the missing spokes show as gaps.
 */

export const RADAR_MAX = 10;

export interface Point {
  x: number;
  y: number;
}

export interface RadarFrame {
  /** centre x and y */
  cx: number;
  cy: number;
  /** radius of the outer (value 10) ring */
  radius: number;
}

/**
 * Angle of spoke `i` of `count`, in radians. Spoke 0 points straight up and
 * the rest go clockwise, so the first area reads at twelve o'clock.
 */
export function spokeAngle(i: number, count: number): number {
  return -Math.PI / 2 + (2 * Math.PI * i) / count;
}

/**
 * Where `value` sits on spoke `i`. Values are clamped to 0..10: the entry
 * control only allows 1..10, but a bad row must not draw outside the chart.
 */
export function radarPoint(
  i: number,
  count: number,
  value: number,
  frame: RadarFrame,
): Point {
  const v = Math.min(RADAR_MAX, Math.max(0, value));
  const r = (v / RADAR_MAX) * frame.radius;
  const a = spokeAngle(i, count);
  return { x: round(frame.cx + r * Math.cos(a)), y: round(frame.cy + r * Math.sin(a)) };
}

/** The end of spoke `i` (value 10). */
export function spokeEnd(i: number, count: number, frame: RadarFrame): Point {
  return radarPoint(i, count, RADAR_MAX, frame);
}

/** The points of ring `level` (0..10), one per spoke, as an SVG polygon string. */
export function ringPoints(level: number, count: number, frame: RadarFrame): string {
  return Array.from({ length: count }, (_, i) => radarPoint(i, count, level, frame))
    .map((p) => `${p.x},${p.y}`)
    .join(" ");
}

export interface RadarShape {
  /** one entry per spoke; null where the area has no reading */
  points: (Point | null)[];
  /** SVG path for the filled area; "" when nothing can be filled */
  fill: string;
  /** SVG path for the outline; "" when no two neighbours have values */
  outline: string;
  /** true when every spoke has a value */
  complete: boolean;
}

/**
 * The shape for one reading. `values[i]` belongs to spoke `i`; `null` (or a
 * non-finite number) means no reading for that area.
 */
export function radarShape(
  values: readonly (number | null)[],
  frame: RadarFrame,
): RadarShape {
  const count = values.length;
  const points = values.map((v, i) =>
    v === null || !Number.isFinite(v) ? null : radarPoint(i, count, v, frame),
  );
  const present = points.filter((p): p is Point => p !== null);
  const complete = count > 0 && present.length === count;

  if (complete && count >= 3) {
    const d = `M${present.map((p) => `${p.x},${p.y}`).join("L")}Z`;
    return { points, fill: d, outline: d, complete };
  }

  // Neighbouring pairs (i, i+1), wrapping round, where both have a value.
  // With two spokes the wrap would join the same pair twice, so stop at one.
  const pairs: [Point, Point][] = [];
  const last = count === 2 ? 1 : count;
  for (let i = 0; i < last && count > 1; i++) {
    const a = points[i];
    const b = points[(i + 1) % count];
    if (a && b) pairs.push([a, b]);
  }
  const c = `${frame.cx},${frame.cy}`;
  const fill = pairs
    .map(([a, b]) => `M${c}L${a.x},${a.y}L${b.x},${b.y}Z`)
    .join("");
  const outline = pairs.map(([a, b]) => `M${a.x},${a.y}L${b.x},${b.y}`).join("");
  return { points, fill, outline, complete };
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * One day's reading, one value per area in the order given, `null` where the
 * area has no rating that day. Takes plain {observedOn, areaId, value} rows
 * (the latest-per-day `piem_ratings` view).
 */
export function readingFor(
  areaIds: readonly string[],
  ratings: readonly { observedOn: string; areaId: string; value: number }[],
  day: string,
): (number | null)[] {
  return areaIds.map(
    (id) => ratings.find((r) => r.observedOn === day && r.areaId === id)?.value ?? null,
  );
}

/**
 * The latest day before `day` that has any rating for these areas, or null.
 * That is the "previous reading" the radar can show as an outline. It is the
 * last day a reading was given, not "yesterday": a skipped day is not a day
 * with a reading of nothing.
 */
export function previousReadingDay(
  areaIds: readonly string[],
  ratings: readonly { observedOn: string; areaId: string }[],
  day: string,
): string | null {
  let best: string | null = null;
  for (const r of ratings) {
    if (r.observedOn < day && areaIds.includes(r.areaId) && (best === null || r.observedOn > best)) {
      best = r.observedOn;
    }
  }
  return best;
}
