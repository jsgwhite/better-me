/**
 * Measurement domain types.
 *
 * REVISED after research/2026-09-01-goal-tracking-ux.md.
 *
 * The first cut used a single `kind` enum, which conflated two independent
 * questions: what shape is the value, and what counts as success? That made
 * "quantity" and "limit" separate kinds when they are the same value with a
 * different comparison. Two orthogonal axes generate all eight types:
 *
 *     valueKind   what you record   → picks the CONTROL
 *     evaluation  what it means     → picks the VERDICT
 *
 * Consequence worth noting: `evaluation: "none"` is not a gap in the model,
 * it is the correct answer for subjective ratings. A mood score has no
 * pass/fail and the type system now says so.
 */

export type ValueKind = "bool" | "count" | "quantity" | "duration" | "rating";
export type Evaluation = "none" | "at_least" | "at_most" | "within_band";

/**
 * Every observation carries a state. A skipped day is DATA — "not applicable"
 * is a different fact from "never answered", and only recording one of them
 * makes the chart lie about coverage.
 */
export type EntryState = "logged" | "skipped";

export interface Metric {
  id: string;
  name: string;
  valueKind: ValueKind;
  evaluation: Evaluation;
  unit?: string;
  /** at_least: reach it. at_most: stay under it. */
  target?: number;
  bandLow?: number;
  bandHigh?: number;
}

/**
 * `observedOn` is a plain YYYY-MM-DD date, NOT a timestamp. Logging yesterday's
 * gym session at 9am today must record yesterday. Using a created-at timestamp
 * here is the most common bug in trackers.
 */
export interface Entry {
  metricId: string;
  observedOn: string;
  state: EntryState;
  /** undefined when skipped */
  value?: number;
  note?: string;
}

export interface Goal {
  id: string;
  statement: string;
  /** null is legitimate: some goals are not measurable, and that is the point. */
  metricId: string | null;
  targetDate?: string;
  note?: string;
  /**
   * ISO timestamps (#74). Set by the store on create and on every edit.
   * undefined for a goal from before they were kept: its real dates are not
   * known, and none is invented for it.
   */
  createdAt?: string;
  updatedAt?: string;
}

export interface Task {
  id: string;
  /** null is legitimate: a standalone task need not belong to a goal. */
  goalId: string | null;
  title: string;
  estimateMinutes?: number;
  actualMinutes?: number;
  dueOn?: string;
  doneOn?: string;
}

/** Which control to render. Derived from valueKind alone. */
export const CONTROL_FOR: Record<ValueKind, string> = {
  bool: "yes-no-skip",
  count: "stepper",
  quantity: "number",
  duration: "number",
  rating: "chips",
};

export const KIND_LABEL: Record<ValueKind, string> = {
  bool: "Yes / no",
  count: "Count",
  quantity: "Amount",
  duration: "Duration",
  rating: "Rating",
};

/**
 * Prefilling a subjective value fabricates data the user never gave.
 * Slow-moving quantities are safe to carry forward; feelings are not.
 */
export function isPrefillable(m: Metric): boolean {
  return m.valueKind === "quantity" || m.valueKind === "duration";
}

export type Verdict = "met" | "under" | "over" | "logged" | "skipped" | "none";

/** Pure. Neutral by design — returns a state, never a score or a reward. */
export function verdictFor(metric: Metric, entry: Entry | undefined): Verdict {
  if (!entry) return "none";
  if (entry.state === "skipped") return "skipped";
  const v = entry.value;
  if (v === undefined) return "none";

  switch (metric.evaluation) {
    case "none":
      return "logged";
    case "at_least":
      return metric.target !== undefined && v >= metric.target ? "met" : "under";
    case "at_most":
      return metric.target !== undefined && v <= metric.target ? "met" : "over";
    case "within_band": {
      const { bandLow: lo, bandHigh: hi } = metric;
      if (lo === undefined || hi === undefined) return "logged";
      if (v < lo) return "under";
      if (v > hi) return "over";
      return "met";
    }
  }
}

/**
 * Coverage, not a streak. "12 of the last 30 days" describes how much data the
 * chart is built on. It is a caveat on the graph, not a score to protect —
 * which is why it counts skipped days as answered.
 */
export function coverage(
  entries: Entry[],
  metricId: string,
  days: number,
  today: string,
): number {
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
