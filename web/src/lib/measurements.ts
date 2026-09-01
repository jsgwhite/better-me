/**
 * Measurement domain types.
 *
 * The whole "track anything" idea reduces to one table plus a `kind` tag.
 * EEG hours, gym minutes and coffees are not three features — they are three
 * rows in `metrics` with different kinds.
 */

export const MEASUREMENT_KINDS = [
  "binary",
  "count",
  "quantity",
  "limit",
  "band",
  "rating",
  "duration",
] as const;

export type MeasurementKind = (typeof MEASUREMENT_KINDS)[number];

/** How each kind behaves — drives both the input control and the verdict. */
export const KIND_META: Record<
  MeasurementKind,
  { label: string; control: string; blurb: string }
> = {
  binary: { label: "Yes / no", control: "checkbox", blurb: "Did it or didn't" },
  count: { label: "Count", control: "stepper", blurb: "How many" },
  quantity: { label: "Amount", control: "number", blurb: "Toward a target" },
  limit: { label: "Limit", control: "number", blurb: "Stay under a ceiling" },
  band: { label: "Range", control: "number", blurb: "Keep within a range" },
  rating: { label: "Rating", control: "slider", blurb: "Subjective 1–10" },
  duration: { label: "Duration", control: "timer", blurb: "Minutes elapsed" },
};

/** The DEFINITION — "coffee, in cups". */
export interface Metric {
  id: string;
  name: string;
  kind: MeasurementKind;
  unit?: string;
  /** quantity: aim for this. limit: stay under this. */
  target?: number;
  /** band only */
  bandLow?: number;
  bandHigh?: number;
}

/**
 * The OBSERVATION — "3 cups, Tuesday".
 *
 * `observedOn` is a plain YYYY-MM-DD date, NOT a timestamp. Logging yesterday's
 * gym session at 9am today must record yesterday. Using a created-at timestamp
 * for this is the most common bug in trackers.
 */
export interface Entry {
  metricId: string;
  observedOn: string;
  value: number;
  note?: string;
}

/** A goal may point at a metric — or deliberately not. See `verdict` below. */
export interface Goal {
  id: string;
  statement: string;
  /** null is legitimate: some goals are not measurable, and that is the point. */
  metricId: string | null;
  targetDate?: string;
  note?: string;
}

export interface Task {
  id: string;
  goalId: string;
  title: string;
  estimateMinutes?: number;
  actualMinutes?: number;
  dueOn?: string;
  doneOn?: string;
}

export type Verdict = "met" | "under" | "over" | "logged" | "none";

/**
 * Pure. Given a metric and today's value, what do we say about it?
 *
 * Deliberately returns a neutral verdict, never a score or a reward.
 */
export function verdictFor(metric: Metric, value: number | undefined): Verdict {
  if (value === undefined) return "none";
  switch (metric.kind) {
    case "binary":
      return value > 0 ? "met" : "under";
    case "quantity":
    case "duration":
    case "count":
      if (metric.target === undefined) return "logged";
      return value >= metric.target ? "met" : "under";
    case "limit":
      if (metric.target === undefined) return "logged";
      return value <= metric.target ? "met" : "over";
    case "band": {
      const { bandLow: lo, bandHigh: hi } = metric;
      if (lo === undefined || hi === undefined) return "logged";
      if (value < lo) return "under";
      if (value > hi) return "over";
      return "met";
    }
    case "rating":
      return "logged";
  }
}

/** "12 of the last 30 days" — a record, not a streak to protect. */
export function daysLogged(entries: Entry[], metricId: string, days: number, today: string): number {
  const end = new Date(today + "T00:00:00Z").getTime();
  const start = end - (days - 1) * 86_400_000;
  const seen = new Set<string>();
  for (const e of entries) {
    if (e.metricId !== metricId) continue;
    const t = new Date(e.observedOn + "T00:00:00Z").getTime();
    if (t >= start && t <= end) seen.add(e.observedOn);
  }
  return seen.size;
}

export function shiftDate(iso: string, deltaDays: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}
