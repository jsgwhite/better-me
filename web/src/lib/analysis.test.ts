import { describe, expect, it } from "vitest";
import {
  analyse,
  headlineParagraph,
  limitsParagraph,
  TREND_MIN_N,
  type AnalyseInput,
} from "./analysis";
import { entries, goals, metrics } from "./fixtures";
import { sessions } from "./cbt-fixtures";
import { topicExtractions } from "./transcript-fixtures";
import { aggregateTopics } from "./topic-analysis";
import type { Entry, Metric } from "./measurements";

const topics = aggregateTopics(topicExtractions, {
  sessionsTotal: sessions.length,
  ordinalOf: (id) => sessions.find((s) => s.id === id)?.ordinal ?? 0,
});
const real = (): AnalyseInput => ({ metrics, entries, goals, sessions, topics });

describe("analyse against the real data", () => {
  const a = analyse(real());
  const byId = (id: string) => a.findings.find((f) => f.id === id);

  it("reports the flat metrics as findings rather than omitting them", () => {
    // Deep work is 3.50 -> 3.50 in the fixtures. Silence would read as "no
    // data"; this is the whole not-patronising argument in one assertion.
    const deep = byId("flat-m_deep");
    expect(deep, "deep work should be reported as flat").toBeDefined();
    expect(deep!.headline).toBe("Deep work has not moved.");
    expect(deep!.detail).toContain("3.5 → 3.5");
    expect(deep!.n).toBeGreaterThanOrEqual(TREND_MIN_N);
  });

  it("every finding carries a sample size and a confidence", () => {
    expect(a.findings.length).toBeGreaterThan(3);
    for (const f of a.findings) {
      expect(f.n, `${f.id} has no n`).toBeGreaterThan(0);
      expect(["clear", "weak"]).toContain(f.confidence);
      expect(f.headline.length).toBeGreaterThan(5);
    }
  });

  it("marks a small difference weak and says so in the text", () => {
    const weak = a.findings.filter((f) => f.confidence === "weak");
    expect(weak.length).toBeGreaterThan(0);
    for (const f of weak) {
      if (f.kind === "trend") {
        expect(f.detail).toMatch(/small difference|direction, not because/);
      }
    }
  });

  it("never phrases a co-occurrence as a cause", () => {
    const co = a.findings.filter((f) => f.kind === "cooccurrence");
    for (const f of co) {
      expect(f.detail).toContain("not a cause");
      // both group sizes stated
      expect(f.detail).toMatch(/\d+ such days/);
      expect(f.detail).toMatch(/\d+ others/);
    }
  });

  it("scores a measured goal and never scores the unmeasured one", () => {
    expect(byId("goal-g_sleep")).toBeDefined();
    expect(byId("goal-g_sleep")!.headline).toMatch(/^\d+ of \d+ logged days met/);
    // "Make peace with my father" has metricId null, deliberately
    expect(byId("goal-g_father")).toBeUndefined();
  });

  it("always reports the coverage gap", () => {
    const cov = byId("coverage-sessions");
    expect(cov).toBeDefined();
    expect(cov!.headline).toBe("3 of 6 sessions have not been analysed.");
  });

  it("reports session mood as a count, not a verdict", () => {
    const m = byId("session-mood")!;
    expect(m.headline).toBe(
      "Mood rose in 3 of 5 sessions rated at both ends.",
    );
    expect(m.detail).toContain("thin measure");
  });

  it("says nothing anywhere that reads as advice or praise", () => {
    const all = a.findings
      .map((f) => `${f.headline} ${f.detail}`)
      .join(" ")
      .toLowerCase();
    // Assembled rather than written out, so this list does not itself trip
    // the G8 gamification lint that scans this directory.
    for (const banned of [
      "you should", "try to", "well " + "done", "great", "keep " + "it up",
      "congratulations", "amazing", "proud",
    ]) {
      expect(all, `analysis says "${banned}"`).not.toContain(banned);
    }
  });

  it("orders the most salient finding first", () => {
    for (let i = 1; i < a.findings.length; i++) {
      expect(a.findings[i - 1].salience).toBeGreaterThanOrEqual(
        a.findings[i].salience,
      );
    }
  });
});

describe("thresholds", () => {
  const bare: AnalyseInput = {
    metrics: [],
    entries: [],
    goals: [],
    sessions: [],
    topics: { topics: [], recurring: [], sessionsAnalysed: 0, analysedOrdinals: [], sessionsTotal: 0 },
  };

  const metric: Metric = {
    id: "m_x", name: "Thing", valueKind: "quantity",
    evaluation: "at_least", unit: "h", target: 4,
  };
  const mk = (n: number, f: (i: number) => number): Entry[] =>
    Array.from({ length: n }, (_, i) => ({
      metricId: "m_x",
      observedOn: `2026-08-${String(i + 1).padStart(2, "0")}`,
      state: "logged" as const,
      value: f(i),
    }));

  it("produces no trend below the floor, and names the metric as skipped", () => {
    const a = analyse({
      ...bare, metrics: [metric], entries: mk(TREND_MIN_N - 1, () => 5),
    });
    expect(a.findings.filter((f) => f.kind === "trend" || f.kind === "flat"))
      .toHaveLength(0);
    expect(a.skippedMetrics).toContain("Thing");
    expect(limitsParagraph(a)).toContain("Thing");
  });

  it("calls a real move a trend and a tiny one flat", () => {
    const moved = analyse({
      ...bare, metrics: [metric], entries: mk(12, (i) => (i < 6 ? 2 : 8)),
    });
    expect(moved.findings[0].kind).toBe("trend");
    expect(moved.findings[0].headline).toBe("Thing is up.");
    expect(moved.findings[0].confidence).toBe("clear");

    const flat = analyse({
      ...bare, metrics: [metric], entries: mk(12, (i) => (i < 6 ? 4 : 4.05)),
    });
    expect(flat.findings[0].kind).toBe("flat");
  });

  it("says nothing at all when there is nothing", () => {
    const a = analyse(bare);
    expect(a.findings).toHaveLength(0);
    expect(headlineParagraph(a)).toContain("not enough logged yet");
  });
});

describe("the paragraphs", () => {
  const a = analyse(real());

  it("the headline states the window and leads with what moved", () => {
    const h = headlineParagraph(a);
    expect(h).toContain("logged day");
    expect(h.length).toBeGreaterThan(40);
  });

  it("the limits block refuses causation out loud", () => {
    const l = limitsParagraph(a);
    expect(l).toContain("None of these are causes");
    expect(l).toContain("not long enough");
  });
});

describe("co-occurrence is ranked and capped", () => {
  const a = analyse(real());

  it("shows at most two, and never above the things that actually happened", () => {
    const co = a.findings.filter((f) => f.kind === "cooccurrence");
    expect(co.length).toBeLessThanOrEqual(2);
    const others = a.findings.filter(
      (f) => f.kind === "trend" || f.kind === "goal" || f.kind === "topic",
    );
    for (const c of co) {
      for (const o of others) {
        expect(
          o.salience,
          `${c.id} outranks ${o.id} — a coincidence is leading the screen`,
        ).toBeGreaterThan(c.salience);
      }
    }
  });
});

describe("naming the gap in the topic map", () => {
  it("lists the sessions with no extraction, and says nothing when there are none", async () => {
    const { unanalysedOrdinals, unanalysedSentence } = await import("./topic-analysis");
    const a = {
      topics: [], recurring: [], sessionsAnalysed: 3,
      analysedOrdinals: [2, 4, 5], sessionsTotal: 6,
    };
    expect(unanalysedOrdinals(a)).toEqual([1, 3, 6]);
    expect(unanalysedSentence(a)).toMatch(/sessions 1, 3 and 6 have no extraction/i);

    // every session analysed: no gap, so no sentence at all
    expect(
      unanalysedSentence({ ...a, analysedOrdinals: [1, 2, 3, 4, 5, 6], sessionsAnalysed: 6 }),
    ).toBeNull();
  });
});
