/**
 * The logic behind the MCP `log_entry` tool, kept pure so it is tested like
 * any other module and the MCP layer stays a thin adapter.
 *
 * Two steps, both of which can say "no" in words a model can act on:
 *
 *  1. resolveHabit — turn what the person said ("walk", "mood") into one of
 *     their habits. No match, or several, returns the real names so the model
 *     can pick one and retry. Guessing would write to the wrong habit.
 *  2. planEntry — check and coerce the value for that habit's kind and build
 *     the Entry to store, noting what it replaces.
 *
 * The verdict comes from the same verdictFor the app uses, so it stays
 * neutral: a state, never a score.
 */
import { verdictFor, type Entry, type Metric, type Verdict } from "./measurements";

export type Resolved =
  | { ok: true; metric: Metric }
  | { ok: false; reason: "none" | "ambiguous"; candidates: string[] };

const norm = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** exact → unique prefix → unique contains (either way round). */
export function resolveHabit(metrics: Metric[], query: string): Resolved {
  const q = norm(query);
  const all = metrics.map((m) => m.name);
  if (!q) return { ok: false, reason: "none", candidates: all };

  const tiers: ((n: string) => boolean)[] = [
    (n) => n === q,
    (n) => n.startsWith(q),
    (n) => n.includes(q) || q.includes(n),
  ];
  for (const match of tiers) {
    const hits = metrics.filter((m) => norm(m.name) && match(norm(m.name)));
    if (hits.length === 1) return { ok: true, metric: hits[0] };
    if (hits.length > 1)
      return { ok: false, reason: "ambiguous", candidates: hits.map((m) => m.name) };
  }
  return { ok: false, reason: "none", candidates: all };
}

export interface LogInput {
  value?: number | boolean;
  state?: "logged" | "skipped";
  observedOn: string;
  note?: string;
}

export type Planned =
  | {
      ok: true;
      entry: Entry;
      verdict: Verdict;
      /** the value this overwrites on that day, or null if the day was empty */
      replaced: { state: Entry["state"]; value?: number } | null;
    }
  | { ok: false; message: string };

/** Turn the input into a stored value for this kind of habit, or say why not. */
function coerce(metric: Metric, value: number | boolean | undefined): number | string {
  const kind = metric.valueKind;
  if (kind === "bool") {
    if (value === undefined || value === true) return 1;
    if (value === false) return 0;
    if (value === 0 || value === 1) return value;
    return `"${metric.name}" is yes/no: send true or false.`;
  }
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return `"${metric.name}" needs a number${metric.unit ? ` in ${metric.unit}` : ""}.`;
  }
  if (value < 0) return `"${metric.name}" can't be negative.`;
  if (kind === "count" && !Number.isInteger(value))
    return `"${metric.name}" is a count: send a whole number.`;
  if (kind === "rating" && (!Number.isInteger(value) || value > 10))
    return `"${metric.name}" is a rating from 0 to 10.`;
  return value;
}

export function planEntry(
  metric: Metric,
  input: LogInput,
  existing: Entry | undefined,
  today: string,
): Planned {
  if (input.observedOn > today) {
    return { ok: false, message: `${input.observedOn} is in the future; today is ${today}.` };
  }
  const replaced = existing ? { state: existing.state, value: existing.value } : null;

  if (input.state === "skipped") {
    const entry: Entry = {
      metricId: metric.id,
      observedOn: input.observedOn,
      state: "skipped",
      note: input.note,
    };
    return { ok: true, entry, verdict: verdictFor(metric, entry), replaced };
  }

  const v = coerce(metric, input.value);
  if (typeof v === "string") return { ok: false, message: v };
  const entry: Entry = {
    metricId: metric.id,
    observedOn: input.observedOn,
    state: "logged",
    value: v,
    note: input.note,
  };
  return { ok: true, entry, verdict: verdictFor(metric, entry), replaced };
}
