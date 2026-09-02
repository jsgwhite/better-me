/**
 * Tests for insight reactions. Hand-written.
 *
 * The one that matters: an unrated point is never counted as "Not really".
 */
import { describe, expect, it } from "vitest";
import {
  summariseInsight,
  insightCaption,
  INSIGHT_LEVELS,
  type InsightRatings,
} from "./insight-rating";

const LABELS = ["the clock", "the deadline", "leaving the phone in the kitchen"];

describe("summariseInsight", () => {
  it("keeps unrated distinct from a low reaction", () => {
    const ratings: InsightRatings = { "the clock": "not_really" };
    const s = summariseInsight(LABELS, ratings);
    expect(s.rated).toBe(1);
    expect(s.unrated).toBe(2); // NOT rolled into not_really
    expect(s.landed).toBe(0);
    expect(s.total).toBe(3);
  });

  it("counts landed reactions", () => {
    const s = summariseInsight(LABELS, {
      "the clock": "lands",
      "the deadline": "lands",
      "leaving the phone in the kitchen": "some",
    });
    expect(s).toEqual({ rated: 3, unrated: 0, landed: 2, total: 3 });
  });

  it("handles nothing rated", () => {
    const s = summariseInsight(LABELS, {});
    expect(s).toEqual({ rated: 0, unrated: 3, landed: 0, total: 3 });
  });

  it("ignores a rating for a label not in the list", () => {
    const s = summariseInsight(LABELS, { "some other topic": "lands" });
    expect(s.rated).toBe(0);
    expect(s.landed).toBe(0);
  });

  it("does not treat Object.prototype names as rated", () => {
    // "toString" / "constructor" resolve to inherited members on a plain {}.
    const labels = ["toString", "constructor", "the clock"];
    const s = summariseInsight(labels, {});
    expect(s.rated).toBe(0);
    expect(s.unrated).toBe(3);
  });
});

describe("insightCaption", () => {
  it("never implies unrated points scored zero", () => {
    const c = insightCaption(summariseInsight(LABELS, { "the clock": "lands" }));
    expect(c).toMatch(/1 landed/);
    expect(c).toMatch(/2 not reacted to/);
  });

  it("says so plainly when nothing is rated", () => {
    expect(insightCaption(summariseInsight(LABELS, {}))).toMatch(
      /none reacted to yet/,
    );
  });

  it("handles an empty point list", () => {
    expect(insightCaption(summariseInsight([], {}))).toBe(
      "no points to react to yet",
    );
  });
});

describe("INSIGHT_LEVELS", () => {
  it("is a discrete 3-level scale, ordered low to high", () => {
    expect(INSIGHT_LEVELS.map((l) => l.id)).toEqual([
      "not_really",
      "some",
      "lands",
    ]);
  });
});
