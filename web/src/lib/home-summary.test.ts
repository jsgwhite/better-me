import { describe, expect, it } from "vitest";
import {
  homeSummary,
  daysLoggedLine,
  dateSpan,
  type HomeSummaryInput,
} from "./home-summary";
import { entries, goals, TODAY } from "./fixtures";
import { sessions } from "./cbt-fixtures";
import { topicExtractions } from "./transcript-fixtures";
import { aggregateTopics } from "./topic-analysis";

const realAnalysis = aggregateTopics(topicExtractions, {
  sessionsTotal: sessions.length,
  ordinalOf: (id) => sessions.find((s) => s.id === id)?.ordinal ?? 0,
});

const realInput = (): HomeSummaryInput => ({
  entries,
  today: TODAY,
  sessions,
  goals,
  analysis: realAnalysis,
});

describe("homeSummary against the real fixtures (locks the wireframe numbers)", () => {
  const s = homeSummary(realInput());

  it("logging: 29 of the last 30 days, nothing today", () => {
    expect(s.logging.windowDays).toBe(30);
    expect(s.logging.daysWithAnyEntry).toBe(29);
    expect(s.logging.todayHasEntry).toBe(false);
    expect(s.logging.lastLoggedOn).toBe("2026-08-31");
  });

  it("sessions: 6 total, 3 analysed, 1 still open, with a real span", () => {
    expect(s.sessions.total).toBe(6);
    expect(s.sessions.analysed).toBe(3);
    expect(s.sessions.openCount).toBe(1);
    expect(s.sessions.firstOn).not.toBeNull();
    expect(s.sessions.lastOn).not.toBeNull();
    expect(s.sessions.firstOn! < s.sessions.lastOn!).toBe(true);
  });

  it("goals: 5 total, 3 with a measure (g_garden added for #74)", () => {
    expect(s.goals.total).toBe(5);
    expect(s.goals.withMeasure).toBe(3);
  });

  it("recurring topics are the 2+-session ones, capped at 5, with the singles counted separately", () => {
    expect(s.recurring.length).toBeGreaterThanOrEqual(1);
    expect(s.recurring.length).toBeLessThanOrEqual(5);
    for (const t of s.recurring) expect(t.sessionCount).toBeGreaterThanOrEqual(2);
    expect(s.singleSessionCount).toBeGreaterThan(0);
    expect(s.caption).toMatch(/n = \d+ of \d+ sessions analysed/);
  });
});

describe("homeSummary edge cases (pure)", () => {
  const base: HomeSummaryInput = {
    entries: [],
    today: "2026-09-01",
    sessions: [],
    goals: [],
    analysis: { topics: [], recurring: [], sessionsAnalysed: 0, analysedOrdinals: [], sessionsTotal: 0 },
  };

  it("no data anywhere: zeros where zero is real, null where the data is absent", () => {
    const s = homeSummary(base);
    expect(s.logging.daysWithAnyEntry).toBe(0);
    expect(s.logging.lastLoggedOn).toBeNull();
    expect(s.sessions.total).toBe(0);
    expect(s.sessions.firstOn).toBeNull();
    expect(s.sessions.lastOn).toBeNull();
    expect(s.goals.total).toBe(0);
  });

  it("counts a day once no matter how many metrics were logged on it", () => {
    const s = homeSummary({
      ...base,
      entries: [
        { metricId: "a", observedOn: "2026-08-30", state: "logged", value: 1 },
        { metricId: "b", observedOn: "2026-08-30", state: "logged", value: 2 },
        { metricId: "c", observedOn: "2026-08-30", state: "skipped" },
      ],
    });
    expect(s.logging.daysWithAnyEntry).toBe(1);
    expect(s.logging.lastLoggedOn).toBe("2026-08-30");
  });

  it("excludes entries outside the window but still reports them as last-logged", () => {
    const s = homeSummary({
      ...base,
      entries: [
        { metricId: "a", observedOn: "2026-06-01", state: "logged", value: 1 },
      ],
      windowDays: 30,
    });
    expect(s.logging.daysWithAnyEntry).toBe(0);
    expect(s.logging.lastLoggedOn).toBe("2026-06-01");
  });

  it("todayHasEntry is true only when today itself is in the window set", () => {
    const s = homeSummary({
      ...base,
      entries: [
        { metricId: "a", observedOn: "2026-09-01", state: "logged", value: 1 },
      ],
    });
    expect(s.logging.todayHasEntry).toBe(true);
  });
});

describe("copy helpers", () => {
  it("daysLoggedLine states the denominator, and the empty case reads as a fact", () => {
    expect(
      daysLoggedLine({
        daysWithAnyEntry: 29,
        windowDays: 30,
        lastLoggedOn: "x",
        todayHasEntry: false,
      }),
    ).toBe("29 of the last 30 days");
    expect(
      daysLoggedLine({
        daysWithAnyEntry: 0,
        windowDays: 30,
        lastLoggedOn: null,
        todayHasEntry: false,
      }),
    ).toBe("nothing logged in the last 30 days");
  });

  it("dateSpan formats a range, collapses an equal range, and is empty when a date is missing", () => {
    expect(dateSpan("2026-07-21", "2026-08-25")).toBe("21 Jul – 25 Aug");
    expect(dateSpan("2026-07-21", "2026-07-21")).toBe("21 Jul");
    expect(dateSpan(null, "2026-08-25")).toBe("");
    expect(dateSpan("2026-07-21", null)).toBe("");
  });
});
