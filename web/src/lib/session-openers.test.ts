/**
 * Tests for the session-opening bridge and opener bank. Hand-written.
 *
 * The rule that matters: no fabricated continuity. A bridge only exists when a
 * topic genuinely recurred, and it states its n of N.
 */
import { describe, expect, it } from "vitest";
import {
  OPENER_BANK,
  pickOpeners,
  bridgeFromHistory,
  FIRST_SESSION_ORIENTATION,
} from "./session-openers";
import { aggregateTopics } from "./topic-analysis";
import type { TopicExtraction } from "./topic-extraction";

const ex = (
  sessionId: string,
  labels: string[],
): TopicExtraction => ({
  sessionId,
  sourceTranscriptId: `t-${sessionId}`,
  model: "test",
  extractedAt: "2026-09-03T00:00:00.000Z",
  topics: labels.map((label) => ({
    label,
    salience: 0.5,
    firstMentionMs: 0,
    mentions: 1,
    quote: "q",
  })),
});
const ordinalOf = (id: string) => Number(id.replace("s", ""));

describe("pickOpeners", () => {
  it("returns a deterministic slice of the bank", () => {
    expect(pickOpeners(3)).toEqual(OPENER_BANK.slice(0, 3));
    expect(pickOpeners(3)).toEqual(pickOpeners(3));
  });
  it("clamps to the bank size and to zero", () => {
    expect(pickOpeners(99)).toHaveLength(OPENER_BANK.length);
    expect(pickOpeners(-1)).toEqual([]);
  });
  it("every opener is an open question, not a yes/no prompt", () => {
    for (const o of OPENER_BANK) {
      expect(o.trim().endsWith("?")).toBe(true);
      expect(o.toLowerCase()).not.toMatch(/^(do|did|are|is|have|has|can|will) /);
    }
  });
});

describe("bridgeFromHistory", () => {
  it("is null when nothing has recurred", () => {
    const a = aggregateTopics(
      [ex("s1", ["only here"]), ex("s2", ["different"])],
      { sessionsTotal: 6, ordinalOf },
    );
    expect(bridgeFromHistory(a)).toBeNull();
  });

  it("names the most-recurring topic and states n of N", () => {
    const a = aggregateTopics(
      [
        ex("s1", ["the worry about work", "sleep"]),
        ex("s2", ["the worry about work"]),
        ex("s4", ["the worry about work"]),
      ],
      { sessionsTotal: 6, ordinalOf },
    );
    const b = bridgeFromHistory(a)!;
    expect(b.topicLabel).toBe("the worry about work");
    expect(b.sessionCount).toBe(3);
    expect(b.sessionsTotal).toBe(6);
    expect(b.sessionOrdinals).toEqual([1, 2, 4]);
    expect(b.invitation).toContain("3 of 6");
    expect(b.invitation).toContain("the worry about work");
  });

  it("the invitation never implies better or worse — it only asks", () => {
    const a = aggregateTopics(
      [ex("s1", ["x"]), ex("s2", ["x"])],
      { sessionsTotal: 2, ordinalOf },
    );
    const b = bridgeFromHistory(a)!;
    expect(b.invitation.toLowerCase()).not.toMatch(
      /better|worse|improv|progress|regress|struggl/,
    );
    expect(b.invitation).toMatch(/shifted|else|\?/);
  });
});

describe("FIRST_SESSION_ORIENTATION", () => {
  it("covers privacy, not-therapy, and how to stop", () => {
    const all = FIRST_SESSION_ORIENTATION.join(" ").toLowerCase();
    expect(all).toContain("not therapy");
    expect(all).toMatch(/crisis/);
    expect(all).toMatch(/device|saved|private/);
    expect(all).toMatch(/stop|lead/);
  });
});
