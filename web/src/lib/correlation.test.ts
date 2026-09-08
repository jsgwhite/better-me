import { describe, expect, it } from "vitest";
import {
  MIN_PAIRS,
  SPLIT_MIN_N,
  pairOn,
  spearman,
  contrast,
  correlatePiem,
  describeAssoc,
  type Paired,
  type Assoc,
} from "./correlation";
import type { Area } from "./piem";
import type { Metric, Entry } from "./measurements";
import type { PiemRating } from "./store/types";

/** A run of days as YYYY-MM-DD, so tests read like real recorded dates. */
function days(n: number): string[] {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(2026, 0, 1 + i));
    return d.toISOString().slice(0, 10);
  });
}
function mapFrom(ds: string[], vals: number[]): Map<string, number> {
  const m = new Map<string, number>();
  ds.forEach((d, i) => m.set(d, vals[i]));
  return m;
}

describe("pairOn — the inner join is where 'unrecorded ≠ zero' lives", () => {
  it("drops a day recorded on only one side", () => {
    const ds = days(3);
    const dep = mapFrom(ds, [5, 6, 7]);
    const indep = new Map<string, number>([
      [ds[0], 1],
      [ds[2], 9],
    ]); // ds[1] missing on the independent side
    const pairs = pairOn(dep, indep);
    expect(pairs.map((p) => p.on)).toEqual([ds[0], ds[2]]);
    // the missing day is absent, NOT paired against a fabricated 0
    expect(pairs.some((p) => p.on === ds[1])).toBe(false);
  });
});

describe("spearman", () => {
  it("returns ≈ 1 for a monotonic-increasing relationship", () => {
    const ds = days(12);
    const pairs: Paired[] = ds.map((on, i) => ({ on, x: i, y: i * 2 + 1 }));
    expect(spearman(pairs)!).toBeCloseTo(1, 5);
  });

  it("returns ≈ −1 for a monotonic-decreasing relationship", () => {
    const ds = days(12);
    const pairs: Paired[] = ds.map((on, i) => ({ on, x: i, y: 100 - i }));
    expect(spearman(pairs)!).toBeCloseTo(-1, 5);
  });

  it("returns null below MIN_PAIRS rather than a coefficient it can't support", () => {
    const ds = days(MIN_PAIRS - 1);
    const pairs: Paired[] = ds.map((on, i) => ({ on, x: i, y: i }));
    expect(spearman(pairs)).toBeNull();
  });

  it("returns null when one side has no spread", () => {
    const ds = days(MIN_PAIRS + 2);
    const pairs: Paired[] = ds.map((on, i) => ({ on, x: i, y: 5 }));
    expect(spearman(pairs)).toBeNull();
  });
});

describe("contrast", () => {
  it("computes both means and Ns when each side clears SPLIT_MIN_N", () => {
    const ds = days(SPLIT_MIN_N * 2);
    const dep = new Map<string, number>();
    ds.forEach((d, i) => dep.set(d, i < SPLIT_MIN_N ? 8 : 4));
    const trueDays = new Set(ds.slice(0, SPLIT_MIN_N)); // the high-reading days
    const a = contrast(dep, trueDays);
    expect(a.kind).toBe("contrast");
    if (a.kind !== "contrast") return;
    expect(a.withN).toBe(SPLIT_MIN_N);
    expect(a.withoutN).toBe(SPLIT_MIN_N);
    expect(a.withMean).toBeCloseTo(8);
    expect(a.withoutMean).toBeCloseTo(4);
    expect(a.delta).toBeCloseTo(4);
  });

  it("is too-little when one side is under SPLIT_MIN_N", () => {
    const ds = days(SPLIT_MIN_N + 2);
    const dep = new Map<string, number>();
    ds.forEach((d) => dep.set(d, 6));
    const trueDays = new Set(ds.slice(0, 2)); // only 2 true days
    const a = contrast(dep, trueDays);
    expect(a.kind).toBe("too-little");
  });
});

describe("describeAssoc — honest, and free of causal language", () => {
  const forbidden = ["cause", "because", "improve"];
  const check = (s: string) => {
    expect(s).toMatch(/n = \d+/);
    for (const w of forbidden) expect(s.toLowerCase()).not.toContain(w);
  };

  it("a rank line carries ρ and n, and claims only that they move together", () => {
    check(describeAssoc({ kind: "rank", rho: 0.42, n: 18 }, "Emotional", "Sleep"));
  });

  it("a contrast line names both group sizes and both means", () => {
    const a: Assoc = {
      kind: "contrast",
      withMean: 7.1,
      withN: 12,
      withoutMean: 5.8,
      withoutN: 9,
      delta: 1.3,
      n: 21,
    };
    const s = describeAssoc(a, "Emotional", "Meditated");
    check(s);
    expect(s).toContain("12");
    expect(s).toContain("9");
  });

  it("a too-little line still states n and what is needed", () => {
    check(describeAssoc({ kind: "too-little", n: 4, need: 10 }, "Physical", "Sugar"));
  });
});

describe("correlatePiem — end to end over a small recorded world", () => {
  const areas: Area[] = [
    { id: "physical", name: "Physical", blurb: "", colour: "#000", icon: "P", sort: 0 },
    { id: "emotional", name: "Emotional", blurb: "", colour: "#000", icon: "E", sort: 1 },
  ];
  const metrics: Metric[] = [
    { id: "m_sleep", name: "Sleep", valueKind: "quantity", evaluation: "at_least", target: 7 },
    { id: "m_meds", name: "Meditated", valueKind: "bool", evaluation: "none" },
  ];

  it("ranks a numeric metric and contrasts a bool one, each carrying n", () => {
    const ds = days(14);
    const piemRatings: PiemRating[] = ds.map((observedOn, i) => ({
      observedOn,
      areaId: "physical",
      value: Math.min(10, 3 + i * 0.5),
    }));
    const entries: Entry[] = [
      // sleep rises with the reading -> strong positive rank
      ...ds.map((observedOn, i) => ({
        metricId: "m_sleep",
        observedOn,
        state: "logged" as const,
        value: 6 + i * 0.2,
      })),
      // meditated on the first half only
      ...ds.map((observedOn, i) => ({
        metricId: "m_meds",
        observedOn,
        state: "logged" as const,
        value: i < 7 ? 1 : 0,
      })),
    ];

    const [physical] = correlatePiem({ areas, metrics, entries, piemRatings });
    expect(physical.n).toBe(14);
    const sleep = physical.associations.find((x) => x.metricId === "m_sleep")!;
    expect(sleep.assoc.kind).toBe("rank");
    if (sleep.assoc.kind === "rank") expect(sleep.assoc.rho).toBeGreaterThan(0.9);

    const meds = physical.associations.find((x) => x.metricId === "m_meds")!;
    expect(meds.assoc.kind).toBe("contrast");
  });

  it("an area with no recorded readings is n = 0 and every metric is too-little", () => {
    const ds = days(20);
    const entries: Entry[] = ds.map((observedOn, i) => ({
      metricId: "m_sleep",
      observedOn,
      state: "logged" as const,
      value: 7 + (i % 3),
    }));
    const [, emotional] = correlatePiem({
      areas,
      metrics,
      entries,
      piemRatings: [], // nothing recorded for any area
    });
    expect(emotional.n).toBe(0);
    for (const a of emotional.associations) {
      expect(a.assoc.kind).toBe("too-little");
    }
  });
});
