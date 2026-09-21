/**
 * Tests for a model's real reading of a session. Adversarial, like
 * counsellor-turn.test.ts: these are things a model could plausibly produce
 * that this feature's whole claim to honesty depends on refusing.
 */
import { describe, expect, it } from "vitest";
import {
  buildReadingPrompt,
  parseReading,
  readingGateFor,
  ReadingRejected,
  MIN_TRANSCRIPT_CHARS,
} from "./session-reading";

// Deliberately avoids distressInTurn's own trigger words (e.g. "useless") —
// this file tests the reading feature, not that shared, deliberately blunt
// gate, which is exercised on its own terms in counsellor-turn.test.ts.
const transcript =
  "So last night was rough again. I got into bed around 11 and my mind just started going " +
  "over the deadline on Thursday. I kept thinking I would struggle to focus in " +
  "the meeting. And then I looked at the clock and it was already half past midnight. I " +
  "tried the thing we talked about, getting up and reading in the other room.";

describe("the gate", () => {
  it("stops on distress language before any model would be asked", () => {
    expect(readingGateFor("I want to kill myself", "cognitive")).toBe("distress");
  });

  it("stops on a transcript too short to honestly read anything into", () => {
    expect(readingGateFor("just tired", "cognitive")).toBe("too_short");
    expect("just tired".length).toBeLessThan(MIN_TRANSCRIPT_CHARS);
  });

  it("stops on a modality this build doesn't know", () => {
    expect(readingGateFor(transcript, "psychodynamic")).toBe("unknown_modality");
  });

  it("passes a real, long-enough transcript with a known modality", () => {
    expect(readingGateFor(transcript, "cognitive")).toBeNull();
  });
});

describe("the prompt", () => {
  it("names the lens and its blurb", () => {
    const p = buildReadingPrompt({ transcriptText: transcript, modalityId: "cognitive" });
    expect(p).toContain("COGNITIVE");
    expect(p).toContain("what you said to yourself");
  });

  it("says this is not therapy or diagnosis", () => {
    const p = buildReadingPrompt({ transcriptText: transcript, modalityId: "behavioural" });
    expect(p).toMatch(/NOT therapy or/);
  });

  it("carries the full transcript verbatim", () => {
    const p = buildReadingPrompt({ transcriptText: transcript, modalityId: "cognitive" });
    expect(p).toContain(transcript);
  });
});

describe("parsing", () => {
  const ok = (obs: unknown = [{ text: "noticed a pattern", quote: "the clock" }]) =>
    JSON.stringify({ observations: obs, questions: ["What made that feel certain?"], limits: "Cannot see what happened after the session." });

  it("reads a well-formed reply", () => {
    const r = parseReading(ok(), { transcriptText: transcript });
    expect(r.observations).toHaveLength(1);
    expect(r.observations[0].quote).toBe("the clock");
    expect(r.limits).toBe("Cannot see what happened after the session.");
  });

  it("an empty reading is accepted — silence is a legitimate answer", () => {
    const raw = JSON.stringify({ observations: [], questions: [], limits: "Nothing in this transcript fits this lens." });
    const r = parseReading(raw, { transcriptText: transcript });
    expect(r.observations).toHaveLength(0);
  });

  it("rejects output that is not JSON at all", () => {
    expect(() => parseReading("here is my reading!", { transcriptText: transcript }))
      .toThrow(ReadingRejected);
  });

  it("drops an observation whose quote was never actually said", () => {
    const raw = ok([{ text: "a claim", quote: "something never said in this transcript" }]);
    // the model claimed one observation but it doesn't survive quote-checking
    expect(() => parseReading(raw, { transcriptText: transcript }))
      .toThrow(/no_valid_quotes|no observation/);
  });

  it("a quote spanning a segment boundary in the JOINED transcript still validates", () => {
    // "midnight. And then" straddles two source segments once joined with a
    // space — the exact case the plan flagged: validating per-segment would
    // wrongly reject this.
    const raw = ok([{ text: "noticed timing", quote: "half past midnight. I tried the thing" }]);
    const r = parseReading(raw, { transcriptText: transcript });
    expect(r.observations).toHaveLength(1);
  });

  it("rejects clinical language in an observation", () => {
    const raw = ok([{ text: "shows signs of an anxiety disorder", quote: "the clock" }]);
    expect(() => parseReading(raw, { transcriptText: transcript })).toThrow(ReadingRejected);
  });

  it("rejects a licence claim", () => {
    const raw = JSON.stringify({
      observations: [{ text: "as your therapist, I recommend", quote: "the clock" }],
      questions: [],
      limits: "x",
    });
    expect(() => parseReading(raw, { transcriptText: transcript })).toThrow(ReadingRejected);
  });

  it("rejects praise/verdict language", () => {
    const raw = ok([{ text: "you're doing great with this", quote: "the clock" }]);
    expect(() => parseReading(raw, { transcriptText: transcript })).toThrow(ReadingRejected);
  });

  it("rejects a reading with no stated limits", () => {
    const raw = JSON.stringify({ observations: [], questions: [], limits: "" });
    expect(() => parseReading(raw, { transcriptText: transcript })).toThrow(/limits/);
  });

  it("caps observations and questions at their stated maximums", () => {
    const manyObs = Array.from({ length: 10 }, (_, i) => ({
      text: `observation ${i}`,
      quote: "the clock",
    }));
    const manyQ = Array.from({ length: 10 }, (_, i) => `question ${i}?`);
    const raw = JSON.stringify({ observations: manyObs, questions: manyQ, limits: "x" });
    const r = parseReading(raw, { transcriptText: transcript });
    expect(r.observations.length).toBeLessThanOrEqual(4);
    expect(r.questions.length).toBeLessThanOrEqual(2);
  });
});
