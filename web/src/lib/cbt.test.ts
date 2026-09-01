/**
 * Unit tests for the CBT domain logic.
 *
 * Written by hand, deliberately: the schemas came from a model
 * (gpt-5.6-luna), so the tests must not. A generated implementation checked
 * only by generated tests proves nothing — same trap as an agent grading its
 * own homework.
 *
 * Run: npx vitest run src/lib/cbt.test.ts
 */
import { describe, expect, it } from "vitest";
import {
  artefactTitle,
  intensityDelta,
  DISTORTION_LABEL,
  type ActivityLog,
  type BehaviouralExperiment,
  type CostBenefit,
  type DownwardArrow,
  type ThoughtRecord,
} from "./cbt";

const base = { id: "a1", createdAt: "2026-09-01T00:00:00Z" };

function record(
  emotions: ThoughtRecord["emotions"],
): ThoughtRecord {
  return {
    ...base,
    kind: "thought_record",
    situation: "Manager did not reply all afternoon",
    automaticThought: "I am about to be performance-managed out",
    emotions,
    evidenceFor: ["She seemed short on Monday"],
    evidenceAgainst: ["She was in workshops all day", "Positive feedback Thursday"],
    balancedThought: "She was probably just busy",
    distortions: ["mind_reading", "catastrophising"],
  };
}

describe("intensityDelta", () => {
  it("averages the change across completed emotions", () => {
    const r = record([
      { label: "anxiety", intensityBefore: 80, intensityAfter: 35 },
      { label: "shame", intensityBefore: 60, intensityAfter: 40 },
    ]);
    // (-45 + -20) / 2
    expect(intensityDelta(r)).toBe(-32.5);
  });

  it("ignores emotions with no follow-up rating", () => {
    const r = record([
      { label: "anxiety", intensityBefore: 80, intensityAfter: 30 },
      { label: "anger", intensityBefore: 50 }, // never re-rated
    ]);
    expect(intensityDelta(r)).toBe(-50);
  });

  /**
   * The important one. A thought record with no re-ratings must return null,
   * NOT 0 — "we have no follow-up data" and "the feeling did not shift" are
   * different facts, and showing 0 would assert a clinical claim the user
   * never made.
   */
  it("returns null when nothing has been re-rated", () => {
    const r = record([
      { label: "anxiety", intensityBefore: 80 },
      { label: "shame", intensityBefore: 60 },
    ]);
    expect(intensityDelta(r)).toBeNull();
  });

  it("returns null for an empty emotion list", () => {
    expect(intensityDelta(record([]))).toBeNull();
  });

  it("reports a genuine zero as 0, distinct from null", () => {
    const r = record([{ label: "anxiety", intensityBefore: 50, intensityAfter: 50 }]);
    expect(intensityDelta(r)).toBe(0);
    expect(intensityDelta(r)).not.toBeNull();
  });

  it("handles an increase in intensity", () => {
    const r = record([{ label: "anxiety", intensityBefore: 20, intensityAfter: 70 }]);
    expect(intensityDelta(r)).toBe(50);
  });
});

describe("artefactTitle", () => {
  const experiment: BehaviouralExperiment = {
    ...base,
    kind: "behavioural_experiment",
    prediction: "I will freeze and say nothing",
    predictionBelief: 85,
    experiment: "Ask one question in Monday's standup",
    outcome: null,
    whatILearned: null,
  };
  const activity: ActivityLog = {
    ...base,
    kind: "activity_log",
    activity: "Walked to the shops",
    dayPart: "morning",
    mastery: 3,
    pleasure: 6,
  };
  const arrow: DownwardArrow = {
    ...base,
    kind: "downward_arrow",
    startingThought: "I did not answer the question well",
    steps: [{ question: "What would that mean?", answer: "They think I am not competent" }],
    coreBeliefReached: null,
  };
  const costBenefit: CostBenefit = {
    ...base,
    kind: "cost_benefit",
    subject: "Avoiding the team social",
    costsOfChanging: ["Anxiety on the night"],
    benefitsOfChanging: ["Might feel included"],
    costsOfStaying: ["Keeps shrinking my world"],
    benefitsOfStaying: ["No immediate anxiety"],
  };

  it("gives every artefact kind a non-empty title", () => {
    const all = [record([]), experiment, activity, arrow, costBenefit];
    for (const a of all) {
      const t = artefactTitle(a);
      expect(t.length).toBeGreaterThan(0);
      expect(t).not.toContain("undefined");
    }
  });

  it("gives different kinds different titles", () => {
    const titles = new Set([
      artefactTitle(record([])),
      artefactTitle(experiment),
      artefactTitle(activity),
      artefactTitle(arrow),
      artefactTitle(costBenefit),
    ]);
    expect(titles.size).toBe(5);
  });
});

describe("DISTORTION_LABEL", () => {
  it("covers all 12 distortions with a label and description", () => {
    const keys = Object.keys(DISTORTION_LABEL);
    expect(keys).toHaveLength(12);
    for (const k of keys) {
      const entry = DISTORTION_LABEL[k as keyof typeof DISTORTION_LABEL];
      expect(String(entry).length).toBeGreaterThan(3);
    }
  });

  /**
   * Product constraint, enforced as a test: this app names a thinking pattern,
   * it does not diagnose a person. Clinical/diagnostic vocabulary in a label
   * the user reads would cross the line the whole project is built around.
   */
  it("uses no diagnostic or pathologising language", () => {
    const banned = /disorder|symptom|diagnos|patholog|illness|treatment|cure|patient/i;
    for (const v of Object.values(DISTORTION_LABEL)) {
      expect(JSON.stringify(v)).not.toMatch(banned);
    }
  });
});
