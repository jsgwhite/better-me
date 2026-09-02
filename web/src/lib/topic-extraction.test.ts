/**
 * Tests for the topic-extraction contract.
 *
 * Hand-written. The model produces the extraction; these pin what a valid one
 * must look like and prove the parser fails loudly on everything else.
 */
import { describe, expect, it } from "vitest";
import {
  buildTopicExtractionPrompt,
  parseTopicExtraction,
  TopicExtractionError,
  type TranscriptSegmentLite,
} from "./topic-extraction";

const SEGMENTS: TranscriptSegmentLite[] = [
  { from: 0, to: 5000, text: "So last night was rough again." },
  { from: 5000, to: 9700, text: "over the deadline on Thursday." },
  { from: 19220, to: 24100, text: "I think the clock is the real problem." },
];

const ctx = {
  sessionId: "s1",
  sourceTranscriptId: "t1",
  model: "test-model",
  segmentStarts: [0, 5000, 19220],
};

const goodTopic = (over: Record<string, unknown> = {}) => ({
  label: "the Thursday deadline",
  salience: 0.8,
  firstMentionMs: 5000,
  mentions: 2,
  quote: "over the deadline on Thursday",
  ...over,
});

describe("buildTopicExtractionPrompt", () => {
  it("carries the schema, the verbatim-quote rule and the no-clinical rule", () => {
    const p = buildTopicExtractionPrompt(SEGMENTS);
    expect(p).toContain('"topics"');
    expect(p).toContain("firstMentionMs");
    expect(p.toLowerCase()).toContain("exact substring");
    expect(p.toLowerCase()).toContain("not diagnosing");
    // every segment and its offset is in the prompt
    for (const s of SEGMENTS) {
      expect(p).toContain(s.text);
      expect(p).toContain(`${s.from}-${s.to}ms`);
    }
  });
});

describe("parseTopicExtraction", () => {
  it("accepts a well-formed object and sorts by salience", () => {
    const out = parseTopicExtraction(
      {
        topics: [
          goodTopic({ label: "the clock", salience: 0.5, firstMentionMs: 19220 }),
          goodTopic({ label: "the Thursday deadline", salience: 0.9 }),
        ],
      },
      ctx,
    );
    expect(out.topics.map((t) => t.label)).toEqual([
      "the Thursday deadline",
      "the clock",
    ]);
    expect(out.sessionId).toBe("s1");
    expect(out.model).toBe("test-model");
    expect(out.extractedAt).toMatch(/^\d{4}-\d\d-\d\dT/);
  });

  it("pulls the JSON object out of fenced / chatty model output", () => {
    const raw = 'Sure! Here is the extraction:\n```json\n{"topics":[' +
      JSON.stringify(goodTopic()) +
      "]}\n```\nHope that helps.";
    const out = parseTopicExtraction(raw, ctx);
    expect(out.topics).toHaveLength(1);
  });

  it("throws when there is no JSON at all", () => {
    expect(() => parseTopicExtraction("I could not do that", ctx)).toThrow(
      TopicExtractionError,
    );
  });

  it("treats an empty topics array as a run to retry, not 'nothing to say'", () => {
    expect(() => parseTopicExtraction({ topics: [] }, ctx)).toThrow(/retry/);
  });

  it("rejects clinical / diagnostic language in a label or quote", () => {
    expect(() =>
      parseTopicExtraction(
        { topics: [goodTopic({ label: "a rumination disorder" })] },
        ctx,
      ),
    ).toThrow(/clinical|diagnostic/i);
    expect(() =>
      parseTopicExtraction(
        { topics: [goodTopic({ quote: "the patient reports poor sleep" })] },
        ctx,
      ),
    ).toThrow(/clinical|diagnostic/i);
  });

  it("rejects salience outside 0..1", () => {
    expect(() =>
      parseTopicExtraction({ topics: [goodTopic({ salience: 1.4 })] }, ctx),
    ).toThrow(/salience/);
  });

  it("rejects a non-integer or missing firstMentionMs", () => {
    expect(() =>
      parseTopicExtraction({ topics: [goodTopic({ firstMentionMs: "soon" })] }, ctx),
    ).toThrow(/firstMentionMs/);
  });

  it("rejects mentions < 1", () => {
    expect(() =>
      parseTopicExtraction({ topics: [goodTopic({ mentions: 0 })] }, ctx),
    ).toThrow(/mentions/);
  });

  it("rejects a topic with no anchoring quote", () => {
    expect(() =>
      parseTopicExtraction({ topics: [goodTopic({ quote: "" })] }, ctx),
    ).toThrow(/quote/);
  });

  it("keeps the most salient topics when a model returns more than the cap", () => {
    // 10 topics in ASCENDING salience order — the cap must not lop off the top.
    const topics = Array.from({ length: 10 }, (_, i) =>
      goodTopic({ label: `topic ${i}`, salience: (i + 1) / 20 }),
    );
    const out = parseTopicExtraction({ topics }, ctx);
    expect(out.topics).toHaveLength(8);
    // the two lowest-salience (topic 0, topic 1) are the ones dropped
    expect(out.topics.map((t) => t.label)).not.toContain("topic 0");
    expect(out.topics.map((t) => t.label)).not.toContain("topic 1");
    expect(out.topics[0].label).toBe("topic 9");
  });

  it("rejects a firstMentionMs that is not a real segment offset", () => {
    expect(() =>
      parseTopicExtraction(
        { topics: [goodTopic({ firstMentionMs: 999999 })] },
        ctx,
      ),
    ).toThrow(/not a real segment offset/);
  });

  it("skips the segment-offset check when segmentStarts is empty", () => {
    const out = parseTopicExtraction(
      { topics: [goodTopic({ firstMentionMs: 999999 })] },
      { ...ctx, segmentStarts: [] },
    );
    expect(out.topics[0].firstMentionMs).toBe(999999);
  });

  it("drops exact-duplicate labels rather than double-counting", () => {
    const out = parseTopicExtraction(
      {
        topics: [
          goodTopic({ label: "the clock" }),
          goodTopic({ label: "The Clock", salience: 0.2 }),
        ],
      },
      ctx,
    );
    expect(out.topics).toHaveLength(1);
  });
});
