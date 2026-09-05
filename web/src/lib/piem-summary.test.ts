import { describe, expect, it } from "vitest";
import { readMeasure, readAreas, areaCaption, MIN_DAYS } from "./piem-summary";
import { DEFAULT_AREAS } from "./piem";
import type { Entry, Metric } from "./measurements";
import { metrics as fixtureMetrics, entries as fixtureEntries } from "./fixtures";

const days = (n: number, f: (i: number) => number, id = "m_x"): Entry[] =>
  Array.from({ length: n }, (_, i) => ({
    metricId: id,
    observedOn: `2026-08-${String(i + 1).padStart(2, "0")}`,
    state: "logged" as const,
    value: f(i),
  }));

const atLeast: Metric = {
  id: "m_x", name: "Gym", valueKind: "duration",
  evaluation: "at_least", unit: "min", target: 45,
};
const band: Metric = {
  id: "m_x", name: "Sleep", valueKind: "quantity",
  evaluation: "within_band", unit: "h", bandLow: 7, bandHigh: 9,
};
const untargeted: Metric = {
  id: "m_x", name: "Mood", valueKind: "rating", evaluation: "none",
};

describe("readMeasure — a target gives a real notion of good", () => {
  it("positions by how often the target was met, and states the count", () => {
    const r = readMeasure(atLeast, days(10, (i) => (i < 8 ? 60 : 10)));
    expect(r.basis).toBe("target");
    expect(r.position).toBe(80);
    expect(r.verdict).toBe("good");
    expect(r.detail).toBe("8 of 10 logged days met it");
  });

  it("reads a band the same way", () => {
    const r = readMeasure(band, days(10, (i) => (i < 3 ? 6 : 8)));
    expect(r.position).toBe(70);
    expect(r.detail).toBe("7 of 10 logged days met it");
  });

  it("all-missed sits at the left end and reads poor", () => {
    const r = readMeasure(atLeast, days(10, () => 5));
    expect(r.position).toBe(0);
    expect(r.verdict).toBe("poor");
  });
});

describe("readMeasure — no target means direction only", () => {
  it("says so in the detail and never claims a target was met", () => {
    const r = readMeasure(untargeted, days(10, (i) => (i < 5 ? 4 : 8)));
    expect(r.basis).toBe("direction");
    expect(r.position!).toBeGreaterThan(50);
    expect(r.detail).toContain("there is no target");
    expect(r.detail).not.toContain("met it");
  });

  it("a metric that has not moved reads mixed, not good", () => {
    const r = readMeasure(untargeted, days(12, () => 6));
    expect(r.verdict).toBe("mixed");
    expect(r.detail).toContain("has not moved");
  });

  it("going down lands left of centre", () => {
    const r = readMeasure(untargeted, days(10, (i) => (i < 5 ? 8 : 5)));
    expect(r.position!).toBeLessThan(50);
  });
});

describe("readMeasure — the floor", () => {
  it("below the floor says nothing at all, with no position", () => {
    const r = readMeasure(atLeast, days(MIN_DAYS - 1, () => 60));
    expect(r.position).toBeNull();
    expect(r.verdict).toBe("unknown");
    expect(r.detail).toContain("not enough to read");
  });

  it("nothing logged says exactly that", () => {
    const r = readMeasure(atLeast, []);
    expect(r.n).toBe(0);
    expect(r.detail).toBe("nothing logged yet");
  });

  it("ignores skipped days rather than counting them as zero", () => {
    const es: Entry[] = [
      ...days(6, () => 60),
      { metricId: "m_x", observedOn: "2026-08-20", state: "skipped" },
    ];
    expect(readMeasure(atLeast, es).n).toBe(6);
  });
});

describe("readAreas", () => {
  const metricAreas = new Map<string, string[]>([
    ["m_sleep", ["physical"]],
    ["m_gym", ["physical"]],
    ["m_mood", ["emotional"]],
    ["m_meds", ["emotional"]],
    ["m_deep", ["intellectual"]],
    ["m_screen", ["intellectual", "emotional"]],
  ]);
  const goalAreas = new Map<string, string[]>([
    ["g_sleep", ["physical"]],
    ["g_move", ["physical"]],
    ["g_scroll", ["intellectual", "emotional"]],
    ["g_father", ["meaning"]],
  ]);
  const rs = readAreas({
    areas: DEFAULT_AREAS,
    metrics: fixtureMetrics,
    entries: fixtureEntries,
    metricAreas,
    goalAreas,
  });
  const byId = (id: string) => rs.find((r) => r.area.id === id)!;

  it("returns one reading per area, in display order", () => {
    expect(rs.map((r) => r.area.id)).toEqual([
      "physical", "intellectual", "emotional", "meaning",
    ]);
  });

  it("an area with nothing measured gets NO face rather than a neutral one", () => {
    const m = byId("meaning");
    expect(m.metricCount).toBe(0);
    expect(m.verdict).toBeNull();
    expect(m.position).toBeNull();
    expect(areaCaption(m)).toBe("1 goal · nothing measured");
  });

  it("counts a metric that belongs to two areas in both", () => {
    expect(byId("intellectual").measures.map((x) => x.metricId)).toContain("m_screen");
    expect(byId("emotional").measures.map((x) => x.metricId)).toContain("m_screen");
  });

  it("an area's position never blends in an unreadable measure", () => {
    for (const r of rs) {
      if (r.position === null) continue;
      const readable = r.measures.filter((m) => m.position !== null);
      expect(readable.length).toBeGreaterThan(0);
      const avg =
        readable.reduce((s, m) => s + m.position!, 0) / readable.length;
      expect(r.position).toBeCloseTo(avg, 5);
    }
  });

  it("every measure carries its n, and the caption never invents a total", () => {
    for (const r of rs) {
      for (const m of r.measures) expect(m.n).toBeGreaterThanOrEqual(0);
      expect(areaCaption(r)).toMatch(/goal/);
    }
  });
});
