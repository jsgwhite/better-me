/**
 * The fixture extractions must satisfy the same parser the live route uses —
 * otherwise the scaffold demonstrates a shape the real pipeline would reject.
 * Hand-written.
 */
import { describe, expect, it } from "vitest";
import {
  transcripts,
  topicExtractions,
  transcriptForSession,
  extractionForSession,
} from "./transcript-fixtures";
import { parseTopicExtraction } from "./topic-extraction";
import { aggregateTopics } from "./topic-analysis";
import { sessions } from "./cbt-fixtures";

describe("transcript fixtures", () => {
  it("has exactly one real capture, from whisper", () => {
    const real = transcripts.filter((t) => t.origin === "real-capture");
    expect(real).toHaveLength(1);
    expect(real[0].engineId).toBe("local-whisper");
    expect(real[0].segments.length).toBeGreaterThan(3);
    // offsets are monotonic
    for (let i = 1; i < real[0].segments.length; i++) {
      expect(real[0].segments[i].from).toBeGreaterThanOrEqual(
        real[0].segments[i - 1].from,
      );
    }
  });

  it("every extraction round-trips through the real parser", () => {
    for (const ex of topicExtractions) {
      const reparsed = parseTopicExtraction(
        { topics: ex.topics },
        {
          sessionId: ex.sessionId,
          sourceTranscriptId: ex.sourceTranscriptId,
          model: ex.model,
          segmentStarts: [],
        },
      );
      expect(reparsed.topics.length).toBe(ex.topics.length);
    }
  });

  it("points every extraction at a real session", () => {
    const ids = new Set(sessions.map((s) => s.id));
    for (const ex of topicExtractions) {
      expect(ids.has(ex.sessionId), `${ex.sessionId} not a real session`).toBe(
        true,
      );
    }
  });

  it("labels the real one's model as parent, samples as sample", () => {
    const real = extractionForSession("sleep-session-5")!;
    expect(real.model).toMatch(/parent/);
    for (const ex of topicExtractions.filter(
      (e) => e.sessionId !== "sleep-session-5",
    )) {
      expect(ex.model).toMatch(/sample/);
    }
  });

  it("aggregates into recurring topics across the three analysed sessions", () => {
    const ordinalOf = (id: string) =>
      sessions.find((s) => s.id === id)!.ordinal;
    const a = aggregateTopics(topicExtractions, {
      sessionsTotal: sessions.length,
      ordinalOf,
    });
    expect(a.sessionsAnalysed).toBe(3);
    expect(a.sessionsTotal).toBe(6);
    // "the worry about work" is in sessions 2, 4 and 5 -> recurring, 3 points
    const work = a.topics.find((t) => t.label === "the worry about work");
    expect(work?.sessionCount).toBe(3);
    expect(work?.sessionOrdinals).toEqual([2, 4, 5]);
  });

  it("transcriptForSession / extractionForSession resolve the real one", () => {
    expect(transcriptForSession("sleep-session-5")?.origin).toBe("real-capture");
    expect(extractionForSession("sleep-session-5")?.topics.length).toBeGreaterThan(
      3,
    );
    expect(transcriptForSession("sleep-session-1")).toBeUndefined();
  });
});
