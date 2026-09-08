/**
 * Correlation between the self-recorded daily PIEM reading (the DEPENDENT
 * variable) and everything else the person tracks (INDEPENDENT variables:
 * habits, medications, sugar...). The whole point of the metrics feature:
 * which of the things you do seems to move with how a given area reads.
 *
 * The honesty rules, carried over from `analysis.ts` and made testable here:
 *
 *  - A missing day is ABSENT, never zero. Pairing is an inner join on dates;
 *    a day recorded on only one side simply drops out. `piem_ratings` has no
 *    row for an unrecorded day, so "unrecorded ≠ low" is structural.
 *  - Nothing is claimed below a floor. A rank coefficient needs MIN_PAIRS
 *    overlapping days; each side of a contrast needs SPLIT_MIN_N. Below that
 *    the result is `too-little` — REPORTED, not silently dropped.
 *  - Every result carries its n. There is no code path to a finding without one.
 *  - No causal language, ever. The copy says "moves with" / "a gap between two
 *    groups", never that one thing caused, because-d, or improved another. Two
 *    things moving together is the only claim on offer.
 *  - No p-values. At n≈15–30 they invite significance theatre; the number is
 *    made auditable by showing the paired days instead.
 */
import type { Area } from "./piem";
import type { Metric, Entry } from "./measurements";
import type { PiemRating } from "./store/types";
import { SPLIT_MIN_N } from "./analysis";

export { SPLIT_MIN_N };
/** Overlapping recorded days needed before any rank coefficient is shown. */
export const MIN_PAIRS = 10;

export interface Paired {
  on: string;
  x: number;
  y: number;
}

/**
 * Inner-join two date→value maps. A day recorded on only one side is dropped —
 * this is where "unrecorded ≠ zero" lives.
 */
export function pairOn(
  dep: Map<string, number>,
  indep: Map<string, number>,
): Paired[] {
  const out: Paired[] = [];
  for (const [on, y] of dep) {
    const x = indep.get(on);
    if (x !== undefined) out.push({ on, x, y });
  }
  return out;
}

/** Tie-averaged ranks (1-based), so equal values share the mean of their ranks. */
function ranks(values: number[]): number[] {
  const order = values
    .map((v, i) => ({ v, i }))
    .sort((a, b) => a.v - b.v);
  const r = new Array<number>(values.length);
  let k = 0;
  while (k < order.length) {
    let j = k;
    while (j + 1 < order.length && order[j + 1].v === order[k].v) j++;
    // ranks k..j (0-based) tie; their shared 1-based rank is the average
    const shared = (k + j) / 2 + 1;
    for (let m = k; m <= j; m++) r[order[m].i] = shared;
    k = j + 1;
  }
  return r;
}

/**
 * Spearman's ρ (Pearson on tie-averaged ranks). Returns null below MIN_PAIRS,
 * or when either side has no spread (a rank correlation is undefined then).
 */
export function spearman(pairs: Paired[]): number | null {
  if (pairs.length < MIN_PAIRS) return null;
  const rx = ranks(pairs.map((p) => p.x));
  const ry = ranks(pairs.map((p) => p.y));
  const n = pairs.length;
  const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
  const mx = mean(rx);
  const my = mean(ry);
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    const ax = rx[i] - mx;
    const ay = ry[i] - my;
    num += ax * ay;
    dx += ax * ax;
    dy += ay * ay;
  }
  if (dx === 0 || dy === 0) return null;
  return num / Math.sqrt(dx * dy);
}

export type Assoc =
  | { kind: "too-little"; n: number; need: number }
  | { kind: "rank"; rho: number; n: number }
  | {
      kind: "contrast";
      withMean: number;
      withN: number;
      withoutMean: number;
      withoutN: number;
      delta: number;
      n: number;
    };

const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;

/**
 * Split a dependent series by whether each recorded day is in a "true" set (a
 * binary predictor's on-days, or a metric's target-met days). Either side below
 * SPLIT_MIN_N yields `too-little` — the split is not honest yet.
 */
export function contrast(
  depByDay: Map<string, number>,
  predicateTrueDays: Set<string>,
): Assoc {
  const withVals: number[] = [];
  const withoutVals: number[] = [];
  for (const [on, v] of depByDay) {
    (predicateTrueDays.has(on) ? withVals : withoutVals).push(v);
  }
  if (withVals.length < SPLIT_MIN_N || withoutVals.length < SPLIT_MIN_N) {
    return { kind: "too-little", n: depByDay.size, need: SPLIT_MIN_N };
  }
  const withMean = mean(withVals);
  const withoutMean = mean(withoutVals);
  return {
    kind: "contrast",
    withMean,
    withN: withVals.length,
    withoutMean,
    withoutN: withoutVals.length,
    delta: withMean - withoutMean,
    n: withVals.length + withoutVals.length,
  };
}

export interface AreaCorrelation {
  areaId: string;
  areaName: string;
  /** recorded PIEM days for this area (the dependent sample size) */
  n: number;
  associations: {
    metricId: string;
    metricName: string;
    assoc: Assoc;
  }[];
}

export interface CorrelateInput {
  areas: Area[];
  metrics: Metric[];
  entries: Entry[];
  piemRatings: PiemRating[];
}

/** How strongly an association sorts. `too-little` always sinks to the bottom. */
function strength(a: Assoc): number {
  if (a.kind === "rank") return Math.abs(a.rho);
  if (a.kind === "contrast") return Math.min(Math.abs(a.delta) / 9, 1);
  return -1;
}

/**
 * The whole surface: for each area (dependent), each metric (independent).
 * A bool metric is contrasted on its true-days; a numeric metric is ranked.
 */
export function correlatePiem(input: CorrelateInput): AreaCorrelation[] {
  const { areas, metrics, entries, piemRatings } = input;

  // dependent series, one map per area: observedOn → 1-10 reading
  const depByArea = new Map<string, Map<string, number>>();
  for (const a of areas) depByArea.set(a.id, new Map());
  for (const r of piemRatings) {
    depByArea.get(r.areaId)?.set(r.observedOn, r.value);
  }

  // independent series, one map per metric: observedOn → numeric value.
  // Skipped entries and undefined values are absent, not zero.
  const numericByMetric = new Map<string, Map<string, number>>();
  const trueDaysByMetric = new Map<string, Set<string>>();
  for (const m of metrics) {
    numericByMetric.set(m.id, new Map());
    trueDaysByMetric.set(m.id, new Set());
  }
  for (const e of entries) {
    if (e.state !== "logged" || e.value === undefined) continue;
    numericByMetric.get(e.metricId)?.set(e.observedOn, e.value);
    if (e.value !== 0) trueDaysByMetric.get(e.metricId)?.add(e.observedOn);
  }

  return areas.map((area) => {
    const dep = depByArea.get(area.id) ?? new Map<string, number>();
    const associations = metrics.map((m) => {
      let assoc: Assoc;
      if (m.valueKind === "bool") {
        // contrast the reading on days this was true vs the person's other
        // recorded days
        assoc = contrast(dep, trueDaysByMetric.get(m.id) ?? new Set());
      } else {
        const pairs = pairOn(dep, numericByMetric.get(m.id) ?? new Map());
        const rho = spearman(pairs);
        assoc =
          rho === null
            ? { kind: "too-little", n: pairs.length, need: MIN_PAIRS }
            : { kind: "rank", rho, n: pairs.length };
      }
      return { metricId: m.id, metricName: m.name, assoc };
    });

    associations.sort((a, b) => strength(b.assoc) - strength(a.assoc));
    return { areaId: area.id, areaName: area.name, n: dep.size, associations };
  });
}

/**
 * Honest one-liner for an association. Carries n, names both group sizes for a
 * contrast, and never says cause / because / improve — the copy lives here, not
 * in JSX, so those rules are unit-testable.
 */
export function describeAssoc(
  a: Assoc,
  areaName: string,
  metricName: string,
): string {
  switch (a.kind) {
    case "rank":
      return `${areaName} tends to move with ${metricName}: ρ = ${a.rho.toFixed(
        2,
      )}, n = ${a.n} shared days. Two things moving together, nothing more.`;
    case "contrast":
      return `On days you recorded ${metricName}, ${areaName} averaged ${a.withMean.toFixed(
        1,
      )} (n = ${a.withN}); on your other days, ${a.withoutMean.toFixed(
        1,
      )} (n = ${a.withoutN}). A gap between two groups, not a reason for it.`;
    case "too-little":
      return `Not enough shared days yet for ${metricName}: n = ${a.n}, need ${a.need}.`;
  }
}
