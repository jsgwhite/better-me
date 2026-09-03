/**
 * Tests for the ELIZA reflector. Hand-written.
 *
 * The rules that matter: it flips pronouns, it never answers for the person,
 * every reflection is an open question (or an open prompt), and it is
 * deterministic on the turn index.
 */
import { describe, expect, it } from "vitest";
import { swapPronouns, elizaReflect, ELIZA_DISCLOSURE } from "./eliza";

describe("swapPronouns", () => {
  it("turns first person into second person", () => {
    expect(swapPronouns("I am tired of my job")).toBe("you are tired of your job");
    expect(swapPronouns("I've been putting it off")).toBe(
      "you have been putting it off",
    );
    expect(swapPronouns("it happened to me")).toBe("it happened to you");
  });

  it("only touches whole words", () => {
    expect(swapPronouns("the timing is important")).toBe(
      "the timing is important",
    ); // no "i" inside "timing"
  });
});

describe("elizaReflect", () => {
  it("bounces the statement back as an open question", () => {
    const q = elizaReflect("I keep rehearsing the meeting", 0);
    expect(q).toBe("Why do you say that you keep rehearsing the meeting?");
    expect(q.endsWith("?")).toBe(true);
  });

  it("is deterministic on the turn index and rotates templates", () => {
    const text = "I feel behind on everything";
    expect(elizaReflect(text, 0)).toBe(elizaReflect(text, 0));
    expect(elizaReflect(text, 0)).not.toBe(elizaReflect(text, 1));
  });

  it("strips trailing punctuation before reflecting", () => {
    expect(elizaReflect("I am worried!!!", 2)).not.toContain("!!!");
  });

  it("never produces a yes/no question", () => {
    const inputs = [
      "I am not sure what I want",
      "my week has been all over the place",
      "we never talk about it",
    ];
    for (let i = 0; i < inputs.length; i++) {
      for (let t = 0; t < 7; t++) {
        const q = elizaReflect(inputs[i], t);
        expect(q.toLowerCase()).not.toMatch(
          /^(do|did|are|is|was|were|have|has|can|will|would|should) you/,
        );
      }
    }
  });

  it("falls back to an open prompt for a one- or two-word turn", () => {
    const q = elizaReflect("dunno", 0);
    expect(q.endsWith("?")).toBe(true);
    expect(q.length).toBeGreaterThan(10);
  });

  it("adds no advice of its own (it may still mirror the person's 'should')", () => {
    // A should-free input: nothing advice-shaped should appear in the reply.
    for (let t = 0; t < 7; t++) {
      const q = elizaReflect("my week has been all over the place", t).toLowerCase();
      expect(q).not.toMatch(/\bshould\b|\btry to\b|\bwhy don'?t you\b|\bhave you tried\b/);
    }
    // And when the person says "should", it comes back as THEIR word, mirrored.
    expect(elizaReflect("I should call them back", 0)).toContain("you should");
  });
});

describe("ELIZA_DISCLOSURE", () => {
  it("says plainly that it is not real listening", () => {
    expect(ELIZA_DISCLOSURE.toLowerCase()).toMatch(/not real listening|scripted/);
  });
});
