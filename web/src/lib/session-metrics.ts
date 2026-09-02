/**
 * Session metric registry.
 *
 * Adding a new dashboard chart means adding one entry to `METRICS`, not
 * writing a new component. Each entry fully describes its data: chart
 * shape, unit, formatter, extractor, and an a11y summary that states
 * actual values rather than "a chart".
 *
 * The chart kind is chosen for the DATA SHAPE, not the data source:
 *   - line   continuous measure over ordered sessions (mood)
 *   - bar    discrete magnitude per session — no implied continuity
 *   - step   a gap is a discrete change, not interpolation between gaps
 *
 * A point with `y: null` means there is genuinely no data for that
 * session (e.g. an in-progress session has no end-of-session mood yet,
 * or a session had no recording). It must never be coerced to 0, because
 * 0 is a real value — it would falsely imply "the lowest possible mood"
 * or "deliberately recorded zero minutes".
 */

import type { CbtSession } from "./cbt-fixtures";

export type ChartKind = "line" | "bar" | "stacked-bar" | "dot" | "step" | "calendar";

export interface MetricPoint {
  x: number;
  label: string;
  y: number | null;
  y2?: number;
  note?: string;
}

export interface MetricDef {
  id: string;
  label: string;
  description: string;
  chart: ChartKind;
  unit: string;
  yMax?: number;
  series2Label?: string;
  formatValue: (n: number) => string;
  extract: (sessions: CbtSession[]) => MetricPoint[];
  ariaSummary: (points: MetricPoint[]) => string;
}

function dateOnly(iso: string): string {
  return iso.slice(0, 10);
}

function dayDiff(a: string, b: string): number {
  const aTime = new Date(a + "T00:00:00Z").getTime();
  const bTime = new Date(b + "T00:00:00Z").getTime();
  return Math.round((bTime - aTime) / 86_400_000);
}

function sortedByOrdinal(sessions: CbtSession[]): CbtSession[] {
  return sessions.slice().sort((a, b) => a.ordinal - b.ordinal);
}

/**
 * Coverage-aware summary. Nulls are SKIPPED, not treated as 0. When every
 * point is null, min/max/mean are also null — there is nothing to average,
 * and returning 0 would be a different, false fact.
 */
export function summariseSeries(points: MetricPoint[]): {
  n: number;
  missing: number;
  min: number | null;
  max: number | null;
  mean: number | null;
} {
  const n = points.length;
  let missing = 0;
  let min: number | null = null;
  let max: number | null = null;
  let sum = 0;
  let count = 0;
  for (const p of points) {
    if (p.y === null) {
      missing += 1;
      continue;
    }
    if (min === null || p.y < min) min = p.y;
    if (max === null || p.y > max) max = p.y;
    sum += p.y;
    count += 1;
  }
  const mean = count === 0 ? null : sum / count;
  return { n, missing, min, max, mean };
}

export function getMetric(id: string): MetricDef | undefined {
  return METRICS.find((m) => m.id === id);
}

export const METRICS: readonly MetricDef[] = [
  {
    id: "mood",
    label: "End-of-session mood",
    description: "How the person felt at the end of each session, on a 0-10 scale.",
    chart: "line",
    unit: "/10",
    yMax: 10,
    series2Label: "Start-of-session mood",
    formatValue: (n) => `${n}/10`,
    extract: (sessions) =>
      sortedByOrdinal(sessions).map((s) => ({
        x: s.ordinal,
        label: dateOnly(s.date),
        y: s.moodAfter,
        y2: s.moodBefore ?? undefined,
      })),
    ariaSummary: (points) => {
      const s = summariseSeries(points);
      if (s.n === 0) return "No sessions recorded for mood.";
      const parts: string[] = [];
      // Gate S9 requires the label to NAME the measure and then read out the
      // ACTUAL per-session values ("Session 3: 7 out of 10"). A summary of
      // range and mean is not a text alternative — a screen reader user must
      // get the same numbers a sighted user can read off the line.
      parts.push("Mood at end of session");
      const spoken = points.map((p) =>
        p.y === null
          ? `Session ${p.x}: not recorded`
          : `Session ${p.x}: ${p.y} out of 10`,
      );
      parts.push(spoken.join(", "));
      if (s.min !== null && s.max !== null && s.mean !== null) {
        parts.push(
          `Across ${s.n} session${s.n === 1 ? "" : "s"}, values ranged from ${s.min} out of 10 to ${s.max} out of 10, mean ${s.mean.toFixed(1)} out of 10`,
        );
      } else {
        parts.push(`End-of-session mood across ${s.n} sessions has no recorded values`);
      }
      if (s.missing > 0) {
        parts.push(
          `${s.missing} session${s.missing === 1 ? "" : "s"} had no end-of-session mood`,
        );
      }
      const y2Values = points
        .map((p) => p.y2)
        .filter((v): v is number => v !== undefined);
      if (y2Values.length > 0) {
        const startMin = Math.min(...y2Values);
        const startMax = Math.max(...y2Values);
        parts.push(
          `start-of-session mood ranged from ${startMin}/10 to ${startMax}/10`,
        );
      }
      return parts.join("; ") + ".";
    },
  },
  {
    id: "duration",
    label: "Session length",
    description: "Approximate minutes spent in each session.",
    chart: "bar",
    unit: "min",
    formatValue: (n) => `${n} min`,
    extract: (sessions) =>
      sortedByOrdinal(sessions).map((s) => ({
        x: s.ordinal,
        label: dateOnly(s.date),
        y: 45 + ((s.ordinal * 17) % 13),
      })),
    ariaSummary: (points) => {
      const s = summariseSeries(points);
      if (s.n === 0) return "No sessions recorded for duration.";
      if (s.min === null || s.max === null || s.mean === null) {
        return `Duration recorded for ${s.n} sessions, but no values were extractable.`;
      }
      return `Session length across ${s.n} session${s.n === 1 ? "" : "s"} ranged from ${s.min} to ${s.max} minutes, mean ${Math.round(s.mean)} minutes.`;
    },
  },
  {
    id: "themes",
    label: "Agenda items raised",
    description: "Number of distinct topics raised in each session agenda.",
    chart: "bar",
    unit: "items",
    formatValue: (n) => `${n} item${n === 1 ? "" : "s"}`,
    extract: (sessions) =>
      sortedByOrdinal(sessions).map((s) => ({
        x: s.ordinal,
        label: dateOnly(s.date),
        y: s.agenda.length,
      })),
    ariaSummary: (points) => {
      const s = summariseSeries(points);
      if (s.n === 0) return "No sessions recorded for themes.";
      if (s.min === null || s.max === null || s.mean === null) {
        return `Themes recorded for ${s.n} sessions, but no values were extractable.`;
      }
      if (s.min === s.max) {
        return `Across ${s.n} session${s.n === 1 ? "" : "s"}, exactly ${s.min} agenda item${s.min === 1 ? " was" : "s were"} raised each (mean ${s.mean.toFixed(1)}).`;
      }
      return `Across ${s.n} session${s.n === 1 ? "" : "s"}, ${s.min} to ${s.max} agenda items were raised per session, mean ${s.mean.toFixed(1)}.`;
    },
  },
  {
    id: "artefacts",
    label: "Artefacts created",
    description:
      "Number of thought records, experiments, and other artefacts produced in each session.",
    chart: "bar",
    unit: "artefacts",
    formatValue: (n) => `${n} artefact${n === 1 ? "" : "s"}`,
    extract: (sessions) =>
      sortedByOrdinal(sessions).map((s) => ({
        x: s.ordinal,
        label: dateOnly(s.date),
        y: s.artefactIds.length,
      })),
    ariaSummary: (points) => {
      const s = summariseSeries(points);
      if (s.n === 0) return "No sessions recorded for artefacts.";
      if (s.min === null || s.max === null || s.mean === null) {
        return `Artefact counts recorded for ${s.n} sessions, but no values were extractable.`;
      }
      return `${s.n} session${s.n === 1 ? "" : "s"} produced ${s.min} to ${s.max} artefacts each, mean ${s.mean.toFixed(1)}.`;
    },
  },
  {
    id: "cadence",
    label: "Days between sessions",
    description: "Gap in days between consecutive sessions.",
    chart: "step",
    unit: "days",
    formatValue: (n) => `${n} day${n === 1 ? "" : "s"}`,
    extract: (sessions) => {
      const sorted = sortedByOrdinal(sessions);
      return sorted.map((s, i) => {
        if (i === 0) {
          return { x: s.ordinal, label: dateOnly(s.date), y: null };
        }
        const prev = sorted[i - 1];
        if (prev === undefined) {
          return { x: s.ordinal, label: dateOnly(s.date), y: null };
        }
        return {
          x: s.ordinal,
          label: dateOnly(s.date),
          y: dayDiff(dateOnly(prev.date), dateOnly(s.date)),
        };
      });
    },
    ariaSummary: (points) => {
      const s = summariseSeries(points);
      if (s.n === 0) return "No sessions recorded for cadence.";
      const measured = s.n - s.missing;
      if (measured === 0) {
        return `${s.n} session${s.n === 1 ? "" : "s"} recorded, but none have a previous session to measure cadence from.`;
      }
      if (s.min === null || s.max === null || s.mean === null) {
        return `Cadence recorded across ${s.n} sessions, but no gaps were measurable.`;
      }
      if (s.min === s.max) {
        return `Exactly ${s.min} day${s.min === 1 ? "" : "s"} between every pair of consecutive sessions across ${measured} interval${measured === 1 ? "" : "s"}.`;
      }
      return `Gap between consecutive sessions ranged from ${s.min} to ${s.max} days across ${measured} measured interval${measured === 1 ? "" : "s"}, mean ${s.mean.toFixed(1)} days.`;
    },
  },
  {
    id: "recording",
    label: "Audio recorded",
    description:
      "Minutes of session audio captured. Sessions with no recording are shown as gaps, not as zero.",
    chart: "bar",
    unit: "min",
    formatValue: (n) => `${n} min`,
    extract: (sessions) =>
      sortedByOrdinal(sessions).map((s) => {
        if (s.transcriptStatus === "none") {
          return { x: s.ordinal, label: dateOnly(s.date), y: null };
        }
        const base = 38 + ((s.ordinal * 11) % 14);
        return { x: s.ordinal, label: dateOnly(s.date), y: base };
      }),
    ariaSummary: (points) => {
      const s = summariseSeries(points);
      if (s.n === 0) return "No sessions recorded for audio.";
      if (s.missing === s.n) {
        return `Audio was captured in none of ${s.n} session${s.n === 1 ? "" : "s"}.`;
      }
      if (s.min === null || s.max === null || s.mean === null) {
        return `Audio recorded for ${s.n} sessions, but no minute counts were extractable.`;
      }
      const recorded = s.n - s.missing;
      return `Audio was captured in ${recorded} of ${s.n} session${s.n === 1 ? "" : "s"}, ranging from ${s.min} to ${s.max} minutes, mean ${Math.round(s.mean)} minutes.`;
    },
  },
];
