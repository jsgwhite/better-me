/**
 * Tests for cross-session topic aggregation. Hand-written.
 */
import { describe, expect, it } from "vitest";
import {
  aggregateTopics,
  canDrawRecurrenceLine,
  analysisCaption,
} from "./topic-analysis";
import type { TopicExtraction } from "./topic-extraction";

const ex = (
  sessionId: string,
  topics: { label: string; salience?: number; mentions?: number; quote?: string }[],
): TopicExtraction => ({
  sessionId,
  sourceTranscriptId: `t-${sessionId}`,
  model: "test",
  extractedAt: "2026-09-03T00:00:00.000Z",
  topics: topics.map((t) => ({
    label: t.label,
    salience: t.salience ?? 0.5,
    firstMentionMs: 0,
    mentions: t.mentions ?? 1,
    quote: t.quote ?? "q",
  })),
});

const ordinalOf = (id: string) => Number(id.replace("s", ""));

describe("aggregateTopics", () => {
  it("ignores extractions for sessions that are not in the series", () => {
    const a = aggregateTopics(
      [ex("s1", [{ label: "the clock" }]), ex("sample-x", [{ label: "made up" }])],
      { sessionsTotal: 3, ordinalOf: (id) => (id === "s1" ? 1 : 0) },
    );
    expect(a.topics.map((t) => t.label)).toEqual(["the clock"]);
    expect(a.analysedOrdinals).toEqual([1]);
    expect(a.sessionsAnalysed).toBe(1);
  });

  it("rolls mentions and sessions up per normalised label", () => {
    const a = aggregateTopics(
      [
        ex("s1", [{ label: "the clock", mentions: 2 }]),
        ex("s2", [{ label: "The Clock ", mentions: 3 }]),
        ex("s3", [{ label: "the deadline" }]),
      ],
      { sessionsTotal: 6, ordinalOf },
    );

    const clock = a.topics.find((t) => t.label.toLowerCase() === "the clock")!;
    expect(clock.totalMentions).toBe(5);
    expect(clock.sessionOrdinals).toEqual([1, 2]);
    expect(clock.sessionCount).toBe(2);
    expect(clock.firstSeenOrdinal).toBe(1);
    expect(clock.lastSeenOrdinal).toBe(2);
    expect(clock.quotes).toHaveLength(2);
  });

  it("sorts by session count, then mention total", () => {
    const a = aggregateTopics(
      [
        ex("s1", [{ label: "rare", mentions: 9 }]),
        ex("s2", [{ label: "common" }]),
        ex("s3", [{ label: "common" }]),
      ],
      { sessionsTotal: 3, ordinalOf },
    );
    expect(a.topics[0].label).toBe("common");
  });

  it("reports n and N honestly — analysed vs total", () => {
    const a = aggregateTopics(
      [ex("s1", [{ label: "x" }]), ex("s4", [{ label: "y" }])],
      { sessionsTotal: 6, ordinalOf },
    );
    expect(a.sessionsAnalysed).toBe(2);
    expect(a.sessionsTotal).toBe(6);
    expect(analysisCaption(a)).toBe("topics from n = 2 of 6 sessions analysed");
  });

  it("counts a session once even if a topic is listed twice in it", () => {
    const a = aggregateTopics(
      [ex("s1", [{ label: "sleep" }, { label: "Sleep" }])],
      { sessionsTotal: 6, ordinalOf },
    );
    const sleep = a.topics[0];
    expect(sleep.sessionOrdinals).toEqual([1]);
    expect(sleep.sessionCount).toBe(1);
  });

  it("recurring = appeared in 2+ sessions", () => {
    const a = aggregateTopics(
      [
        ex("s1", [{ label: "a" }, { label: "b" }]),
        ex("s2", [{ label: "a" }]),
      ],
      { sessionsTotal: 6, ordinalOf },
    );
    expect(a.recurring.map((t) => t.label)).toEqual(["a"]);
  });
});

describe("canDrawRecurrenceLine", () => {
  it("withholds the connecting line below 3 appearances (the n=2 rule)", () => {
    const mk = (n: number) =>
      aggregateTopics(
        Array.from({ length: n }, (_, i) => ex(`s${i + 1}`, [{ label: "x" }])),
        { sessionsTotal: 6, ordinalOf },
      ).topics[0];
    expect(canDrawRecurrenceLine(mk(2))).toBe(false);
    expect(canDrawRecurrenceLine(mk(3))).toBe(true);
  });
});
