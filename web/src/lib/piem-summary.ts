/**
 * Reading each area (design/goals — Main, CategoryDrill).
 *
 * Turns metrics and entries into the two things the screens show per measure:
 *
 *   - a GAUGE POSITION, 0..100, left worse and right better. It is a position,
 *     NOT a percentage of anything: hours and a yes/no cannot share a scale, so
 *     they share a direction instead. Nothing renders the number.
 *   - a VERDICT (good | mixed | poor | unknown) which drives the drawn face.
 *
 * And per area, an impression built from those — never an average of them.
 *
 * The honesty rules, each with a test:
 *   - below MIN_DAYS a measure reads `unknown` and contributes to nothing
 *   - a metric with no target (evaluation "none", e.g. Mood) has no notion of
 *     "good", so it is read by DIRECTION OF TRAVEL only and says so
 *   - an area with no readable measure gets no face at all, rather than a
 *     neutral one — Meaning is empty by design and must look empty
 *   - nothing here blends areas together
 *
 * Pure module.
 */

import { verdictFor, type Entry, type Metric } from "./measurements";
import type { Area, AreaId } from "./piem";

/** Below this many logged days a measure says nothing. */
export const MIN_DAYS = 5;

export type Verdict = "good" | "mixed" | "poor" | "unknown";

/** How the position was arrived at — rendered, so the reader knows. */
export type Basis = "target" | "direction" | "none";

export interface MeasureReading {
  metricId: string;
  name: string;
  /** 0..100, left worse, right better. null when unknown. */
  position: number | null;
  verdict: Verdict;
  basis: Basis;
  /** logged days behind it */
  n: number;
  /** the sentence beside the gauge — always carries its n */
  detail: string;
}

export interface AreaReading {
  area: Area;
  measures: MeasureReading[];
  /** null when there is nothing readable — an empty area shows no face */
  verdict: Verdict | null;
  /** null when there is nothing readable */
  position: number | null;
  metricCount: number;
  goalCount: number;
}

const clamp = (n: number) => Math.max(0, Math.min(100, n));
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / (xs.length || 1);

function logged(entries: Entry[], metricId: string): Entry[] {
  return entries
    .filter(
      (e) =>
        e.metricId === metricId && e.state === "logged" && e.value !== undefined,
    )
    .sort((a, b) => a.observedOn.localeCompare(b.observedOn));
}

function verdictFromPosition(pos: number): Verdict {
  if (pos >= 62) return "good";
  if (pos >= 38) return "mixed";
  return "poor";
}

/** Read one measure. */
export function readMeasure(
  metric: Metric,
  entries: Entry[],
): MeasureReading {
  const pts = logged(entries, metric.id);
  const n = pts.length;
  const base = { metricId: metric.id, name: metric.name, n };

  if (n < MIN_DAYS) {
    return {
      ...base,
      position: null,
      verdict: "unknown",
      basis: "none",
      detail:
        n === 0
          ? "nothing logged yet"
          : `only ${n} logged day${n === 1 ? "" : "s"} — not enough to read`,
    };
  }

  // A metric with a target has a real notion of "good": how often it was met.
  if (metric.evaluation !== "none") {
    const met = pts.filter((e) => verdictFor(metric, e) === "met").length;
    const position = clamp((met / n) * 100);
    return {
      ...base,
      position,
      verdict: verdictFromPosition(position),
      basis: "target",
      detail: `${met} of ${n} logged days met it`,
    };
  }

  // No target, so no "good" — only which way it is going. Reported as such.
  const mid = Math.floor(n / 2);
  const a = mean(pts.slice(0, mid).map((e) => e.value!));
  const b = mean(pts.slice(mid).map((e) => e.value!));
  const rel = a === 0 ? 0 : (b - a) / Math.abs(a);
  // +-20% maps to the ends; the middle is "has not moved"
  const position = clamp(50 + (rel / 0.2) * 50);
  const unit = metric.unit ? ` ${metric.unit}` : "";
  const moved = Math.abs(rel) >= 0.05;
  return {
    ...base,
    position,
    verdict: moved ? verdictFromPosition(position) : "mixed",
    basis: "direction",
    detail: moved
      ? `${Number(a.toFixed(2))} → ${Number(b.toFixed(2))}${unit} across ${n} logged days — direction only, there is no target`
      : `${Number(b.toFixed(2))}${unit} across ${n} logged days — has not moved, and there is no target to meet`,
  };
}

export interface AreaInput {
  areas: readonly Area[];
  metrics: Metric[];
  entries: Entry[];
  /** metric id -> the areas it belongs to */
  metricAreas: Map<string, AreaId[]>;
  /** goal id -> the areas it belongs to */
  goalAreas: Map<string, AreaId[]>;
}

/**
 * The metric -> areas and goal -> areas maps `readAreas` takes, built from the
 * store's link rows. One copy, so Home and the PIEM page can never disagree
 * about which habits feed which area.
 */
export function areaMaps(
  metricAreas: readonly { metricId: string; areaId: AreaId }[],
  goalAreas: readonly { goalId: string; areaId: AreaId }[],
): { metricAreas: Map<string, AreaId[]>; goalAreas: Map<string, AreaId[]> } {
  const m = new Map<string, AreaId[]>();
  for (const { metricId, areaId } of metricAreas) {
    m.set(metricId, [...(m.get(metricId) ?? []), areaId]);
  }
  const g = new Map<string, AreaId[]>();
  for (const { goalId, areaId } of goalAreas) {
    g.set(goalId, [...(g.get(goalId) ?? []), areaId]);
  }
  return { metricAreas: m, goalAreas: g };
}

export function readAreas(input: AreaInput): AreaReading[] {
  const { areas, metrics, entries, metricAreas, goalAreas } = input;

  return [...areas]
    .sort((a, b) => a.sort - b.sort)
    .map((area) => {
      const mine = metrics.filter((m) =>
        (metricAreas.get(m.id) ?? []).includes(area.id),
      );
      const measures = mine.map((m) => readMeasure(m, entries));
      const readable = measures.filter((r) => r.position !== null);
      const goalCount = [...goalAreas.values()].filter((ids) =>
        ids.includes(area.id),
      ).length;

      // An area with nothing readable gets NO face. A neutral face would
      // claim we looked and found nothing much; the truth is we cannot look.
      if (readable.length === 0) {
        return {
          area,
          measures,
          verdict: null,
          position: null,
          metricCount: mine.length,
          goalCount,
        };
      }

      const position = clamp(mean(readable.map((r) => r.position!)));
      return {
        area,
        measures,
        verdict: verdictFromPosition(position),
        position,
        metricCount: mine.length,
        goalCount,
      };
    });
}

/** "2 goals · 2 measures", or the honest empty version. */
export function areaCaption(r: AreaReading): string {
  const g = `${r.goalCount} goal${r.goalCount === 1 ? "" : "s"}`;
  if (r.metricCount === 0) return `${g} · nothing measured`;
  return `${g} · ${r.metricCount} measure${r.metricCount === 1 ? "" : "s"}`;
}
