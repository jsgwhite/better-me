/**
 * Tests for the per-session summary contract. Hand-written.
 *
 * The rules that matter: quotes are the person's own words, no clinical
 * language, the goal is carried verbatim and never scored, and `incomplete`
 * sessions are summarised but labelled.
 */
import { describe, expect, it } from "vitest";
import {
  buildSummaryPrompt,
  parseSessionSummary,
  stubSummary,
  storedSessionSummary,
  SessionSummaryError,
  type SummaryInput,
} from "./session-summary";
import { advance, newLiveSession, type LiveSession } from "./live-session";

function sessionWith(
  texts: string[],
  patch: Partial<{ goal: string; closingNote: string; incomplete: boolean }> = {},
): LiveSession {
  let s = advance(newLiveSession("live-1", "2026-09-03T00:00:00.000Z"), {
    type: "OPEN",
    setup: patch.goal ? { goal: patch.goal } : undefined,
  });
  texts.forEach((t, i) => {
    s = advance(s, { type: "PERSON_TURN", text: t, now: `2026-09-03T00:0${i}:00.000Z`, id: `p${i}` });
    s = advance(s, { type: "TOOL_TURN", text: "ok", moveKind: "grounding", id: `t${i}` });
  });
  if (patch.closingNote) s = advance(s, { type: "ADD_CLOSING_NOTE", text: patch.closingNote });
  if (patch.incomplete) s = advance(s, { type: "MARK_INCOMPLETE" });
  return s;
}

const input = (session: LiveSession): SummaryInput => ({
  session,
  recurringTopics: [
    { label: "the worry about work", sessionOrdinals: [1, 2, 4], sessionsTotal: 6 },
  ],
});

describe("buildSummaryPrompt", () => {
  it("numbers the person's turns and carries the goal read-only", () => {
    const p = buildSummaryPrompt(
      input(sessionWith(["I keep checking the clock"], { goal: "sleep better" })),
    );
    expect(p).toContain("[1] I keep checking the clock");
    expect(p).toContain('"sleep better"');
    expect(p.toLowerCase()).toContain("do not judge whether they achieved it");
  });
  it("says no goal was set when there isn't one", () => {
    expect(buildSummaryPrompt(input(sessionWith(["hi"])))).toContain(
      "No goal was set",
    );
  });
});

describe("parseSessionSummary", () => {
  const ctx = (s: LiveSession) => ({
    session: s,
    recurringTopics: input(s).recurringTopics,
    model: "opencode-go/glm-5.3",
  });

  it("accepts topics whose quote is a real span of the transcript", () => {
    const s = sessionWith(["I keep checking the clock at night", "work is loud in my head"]);
    const out = parseSessionSummary(
      JSON.stringify({
        topics: [{ label: "checking the clock", quote: "checking the clock at night" }],
        openThreads: ["What would help you put the clock down?"],
      }),
      ctx(s),
    );
    expect(out.topics).toEqual([
      { label: "checking the clock", quote: "checking the clock at night" },
    ]);
    expect(out.openThreads).toHaveLength(1);
    expect(out.model).toBe("opencode-go/glm-5.3");
  });

  it("rejects a quote that is not the person's words", () => {
    const s = sessionWith(["I keep checking the clock"]);
    expect(() =>
      parseSessionSummary(
        JSON.stringify({ topics: [{ label: "x", quote: "you seem anxious about the clock" }] }),
        ctx(s),
      ),
    ).toThrow(/not the person's words/);
  });

  it("rejects clinical language in a label or thread", () => {
    const s = sessionWith(["I keep checking the clock"]);
    expect(() =>
      parseSessionSummary(
        JSON.stringify({ topics: [], openThreads: ["Is this a sleep disorder?"] }),
        ctx(s),
      ),
    ).toThrow(SessionSummaryError);
  });

  it("caps topics and threads", () => {
    const s = sessionWith(["one two three four five six seven eight"]);
    const out = parseSessionSummary(
      JSON.stringify({
        topics: Array.from({ length: 10 }, (_, i) => ({
          label: `t${i}`,
          quote: "one two",
        })),
        openThreads: Array.from({ length: 5 }, (_, i) => `q${i}?`),
      }),
      ctx(s),
    );
    expect(out.topics.length).toBeLessThanOrEqual(6);
    expect(out.openThreads.length).toBeLessThanOrEqual(2);
  });

  it("surfaces a recurring topic that also came up this session, with n", () => {
    const s = sessionWith(["the worry about work kept me up again"]);
    const out = parseSessionSummary(JSON.stringify({ topics: [], openThreads: [] }), ctx(s));
    expect(out.recurrence).toEqual([
      { label: "the worry about work", sessionIds: [1, 2, 4], sessionCount: 3, sessionsTotal: 6 },
    ]);
  });

  it("carries the goal verbatim and flags an incomplete session", () => {
    const s = sessionWith(["hello"], { goal: "  stop rehearsing  ", incomplete: true });
    const out = parseSessionSummary(JSON.stringify({ topics: [], openThreads: [] }), ctx(s));
    expect(out.forToday.goal).toBe("stop rehearsing");
    expect(out.incomplete).toBe(true);
  });
});

describe("stubSummary", () => {
  it("labels each turn by its first words and quotes it whole, no inference", () => {
    const s = sessionWith(["I keep going over the deadline on Thursday and it will not stop"]);
    const out = stubSummary(input(s));
    expect(out.model).toBe("stub");
    expect(out.topics[0].label).toBe("I keep going over the deadline…");
    expect(out.topics[0].quote).toBe(
      "I keep going over the deadline on Thursday and it will not stop",
    );
    expect(out.openThreads).toEqual([]);
  });
});

describe("storedSessionSummary (a kept summary read back, #65)", () => {
  const kept = () => ({
    ...stubSummary(input(sessionWith(["I keep checking the clock"]))),
    model: "claude-test-model",
  });

  it("returns a model-written summary unchanged", () => {
    const k = kept();
    expect(storedSessionSummary(JSON.parse(JSON.stringify(k)))).toEqual(k);
  });

  it("refuses the stub, even if one somehow got stored", () => {
    expect(storedSessionSummary({ ...kept(), model: "stub" })).toBeNull();
    expect(storedSessionSummary({ ...kept(), model: "" })).toBeNull();
  });

  it("refuses a shape it does not understand rather than half-render it", () => {
    expect(storedSessionSummary(null)).toBeNull();
    expect(storedSessionSummary("text")).toBeNull();
    expect(storedSessionSummary({ ...kept(), version: 99 })).toBeNull();
    expect(storedSessionSummary({ ...kept(), topics: "x" })).toBeNull();
    expect(storedSessionSummary({ ...kept(), topics: [{ label: "x" }] })).toBeNull();
    expect(storedSessionSummary({ ...kept(), openThreads: [1] })).toBeNull();
    expect(storedSessionSummary({ ...kept(), forToday: null })).toBeNull();
    expect(storedSessionSummary({ ...kept(), incomplete: "no" })).toBeNull();
  });
});
