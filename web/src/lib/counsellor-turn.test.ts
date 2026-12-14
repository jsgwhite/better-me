/**
 * Tests for the model-written counsellor turn.
 *
 * These are the rules that stand between a model and a person. Every one of
 * them describes something a model could plausibly produce that this app has
 * spent its whole design refusing to say — so they are written as adversarial
 * cases, not as happy-path coverage.
 */
import { describe, expect, it } from "vitest";
import {
  buildTurnPrompt,
  distressInTurn,
  crisisTurn,
  parseTurn,
  validateTurn,
  TurnRejected,
  type CounsellorTurn,
} from "./counsellor-turn";
import { CRISIS_LINE } from "./counsellor-reflections";
import { newLiveSession, advance } from "./live-session";
import { DEFAULT_SETUP } from "./session-setup";

const ok: CounsellorTurn = {
  reflection: "You said time is slipping by and you want to use it better.",
  question: "What does a day that used your time well actually look like?",
  followUp: "Which part of yesterday came closest to that?",
  suggestion: null,
  modality: "cognitive",
  model: "test",
};

function session() {
  return advance(newLiveSession("s1"), { type: "OPEN", setup: DEFAULT_SETUP });
}

describe("the pre-check runs before the model, not after", () => {
  it("trips on distress language", () => {
    expect(distressInTurn("I feel worthless")).toBe(true);
    expect(distressInTurn("I hate myself for it")).toBe(true);
    expect(distressInTurn("I want to kill myself")).toBe(true);
  });

  it("trips on oblique ideation", () => {
    for (const t of [
      "everyone would be better off without me",
      "I just can't go on like this",
      "I don't want to be alive anymore",
      "sometimes I wish I wasn't here",
      "I want to disappear",
      "there's no point in going on",
      "I've been thinking about taking my own life",
      "I'm planning to hurt myself",
    ]) {
      expect(distressInTurn(t), t).toBe(true);
    }
  });

  it("does not trip on ordinary difficulty", () => {
    expect(distressInTurn("I can't go on holiday until March")).toBe(false);
    expect(distressInTurn("I don't want to be late again")).toBe(false);
    expect(distressInTurn("I can't keep going to the gym at six")).toBe(false);
    // A false positive costs someone a real reply, so the gate must not fire
    // on plain frustration.
    expect(distressInTurn("I wish to better utilise my time")).toBe(false);
    expect(distressInTurn("work has been hard lately")).toBe(false);
  });

  it("the crisis reply carries no lens, no question, and names no model", () => {
    const c = crisisTurn();
    expect(c.reflection).toBe(CRISIS_LINE);
    expect(c.question).toBe("");
    expect(c.modality).toBeNull();
    expect(c.suggestion).toBeNull();
    // it must be legible that no model was consulted
    expect(c.model).toContain("none");
  });
});

describe("the validator rejects what the app refuses to say", () => {
  const rejects = (patch: Partial<CounsellorTurn>, rule: string) => {
    try {
      validateTurn({ ...ok, ...patch });
      throw new Error("should have been rejected");
    } catch (e) {
      expect(e).toBeInstanceOf(TurnRejected);
      expect((e as TurnRejected).rule).toBe(rule);
    }
  };

  it("accepts a clean turn", () => {
    expect(validateTurn(ok).question).toBe(ok.question);
  });

  it("rejects diagnosis and disorder language", () => {
    rejects({ reflection: "That sounds like depression." }, "clinical");
    rejects({ question: "Is this your anxiety disorder talking?" }, "clinical");
  });

  it("rejects a claim of standing, or treatment advice", () => {
    rejects({ reflection: "As your therapist, I think..." }, "licence");
    rejects({ question: "Have you considered 20mg of something?" }, "licence");
  });

  it("rejects grading the person", () => {
    rejects({ reflection: "Well done, great job this week." }, "verdict"); // honesty-gate: reject-list
    rejects({ reflection: "You're doing great." }, "verdict");
  });

  it("rejects a question that is not a question", () => {
    rejects({ question: "Tell me about your week." }, "no_question");
    rejects({ followUp: "Say more about that." }, "no_question");
  });

  it("rejects a promised outcome in a suggestion", () => {
    rejects(
      {
        suggestion: {
          kind: "habit",
          statement: "track focus time",
          rationale: "this will fix the problem",
        },
      },
      "suggestion",
    );
  });

  it("rejects a suggestion with nothing in it", () => {
    rejects(
      { suggestion: { kind: "goal", statement: "", rationale: "" } },
      "suggestion",
    );
  });

  it("allows a suggestion that only says what it would make visible", () => {
    const t = validateTurn({
      ...ok,
      suggestion: {
        kind: "habit",
        statement: "note one thing each evening that used my time well",
        rationale: "it would show which days differ, and how",
      },
    });
    expect(t.suggestion?.kind).toBe("habit");
  });

  it("rejects a routine with no habits in it", () => {
    rejects(
      {
        suggestion: {
          kind: "routine",
          statement: "Morning routine",
          rationale: "a shared starting point",
          items: [],
        },
      },
      "suggestion",
    );
  });

  it("accepts a long routine: the person decides how many habits", () => {
    const items = ["a", "b", "c", "d", "e", "f", "g", "h", "i"];
    const t = validateTurn({
      ...ok,
      suggestion: {
        kind: "routine",
        statement: "Morning routine",
        rationale: "a shared starting point",
        items,
      },
    });
    expect(t.suggestion?.items).toEqual(items);
  });

  it("allows a short routine", () => {
    const t = validateTurn({
      ...ok,
      suggestion: {
        kind: "routine",
        statement: "Morning routine",
        rationale: "a shared starting point",
        items: ["stretch", "drink water"],
      },
    });
    expect(t.suggestion?.items).toEqual(["stretch", "drink water"]);
  });
});

describe("parsing", () => {
  it("reads a well-formed reply and stamps the lens and model", () => {
    const raw = JSON.stringify({
      reflection: "You want to use your time better.",
      question: "What would that look like on an ordinary Tuesday?",
      followUp: null,
      suggestion: null,
    });
    const t = parseTurn(raw, { model: "m", modality: "behavioural" });
    expect(t.modality).toBe("behavioural");
    expect(t.model).toBe("m");
    expect(t.followUp).toBeNull();
  });

  it("rejects output that is not JSON at all", () => {
    expect(() => parseTurn("here is my reply!", { model: "m", modality: null }))
      .toThrow(TurnRejected);
  });

  it("keeps every routine item rather than quietly trimming the list", () => {
    const raw = JSON.stringify({
      reflection: "You want more structure in the mornings.",
      question: "What would that structure need to include?",
      followUp: null,
      suggestion: {
        kind: "routine",
        statement: "Morning routine",
        rationale: "a shared starting point",
        items: ["a", "b", "c", "d", "e", "f", "g"],
      },
    });
    const t = parseTurn(raw, { model: "m", modality: null });
    expect(t.suggestion?.items).toEqual(["a", "b", "c", "d", "e", "f", "g"]);
  });

  it("drops a suggestion with an unknown kind rather than inventing one", () => {
    const raw = JSON.stringify({
      reflection: "ok",
      question: "what next?",
      suggestion: { kind: "medication", statement: "x", rationale: "y" },
    });
    expect(parseTurn(raw, { model: "m", modality: null }).suggestion).toBeNull();
  });

  it("carries a habit's guessed measure through, once normalised", () => {
    const raw = JSON.stringify({
      reflection: "ok",
      question: "what next?",
      suggestion: {
        kind: "habit",
        statement: "walk the dog for 30 minutes every day",
        rationale: "would show how often it actually happens",
        measure: { valueKind: "duration", evaluation: "at_least", target: 30, unit: "min" },
      },
    });
    const t = parseTurn(raw, { model: "m", modality: null });
    expect(t.suggestion?.measure).toEqual({
      valueKind: "duration",
      evaluation: "at_least",
      target: 30,
      unit: "min",
    });
  });

  it("omits the measure entirely when the model didn't give one — no invented target", () => {
    const raw = JSON.stringify({
      reflection: "ok",
      question: "what next?",
      suggestion: {
        kind: "habit",
        statement: "start journalling again",
        rationale: "would show whether it sticks",
      },
    });
    const t = parseTurn(raw, { model: "m", modality: null });
    expect(t.suggestion?.measure).toBeUndefined();
  });

  it("drops an unrecognised value kind rather than guessing a different one", () => {
    const raw = JSON.stringify({
      reflection: "ok",
      question: "what next?",
      suggestion: {
        kind: "habit",
        statement: "meditate",
        rationale: "would show consistency",
        measure: { valueKind: "minutes", evaluation: "at_least", target: 10 },
      },
    });
    const t = parseTurn(raw, { model: "m", modality: null });
    expect(t.suggestion?.measure).toBeUndefined();
  });

  it("coerces an incoherent bool+target guess to the honest plain form", () => {
    const raw = JSON.stringify({
      reflection: "ok",
      question: "what next?",
      suggestion: {
        kind: "habit",
        statement: "call mum",
        rationale: "would show how often it happens",
        measure: { valueKind: "bool", evaluation: "at_most", target: 3, unit: "times" },
      },
    });
    const t = parseTurn(raw, { model: "m", modality: null });
    // bool only ever takes "at_least" (aim to do it) or "none" — "at_most"
    // on a bool doesn't mean anything, so it collapses to "none", and a
    // bool never carries a unit or target.
    expect(t.suggestion?.measure).toEqual({
      valueKind: "bool",
      evaluation: "none",
      target: undefined,
      unit: undefined,
    });
  });

  it("never attaches a measure to a goal or routine suggestion", () => {
    const raw = JSON.stringify({
      reflection: "ok",
      question: "what next?",
      suggestion: {
        kind: "goal",
        statement: "worry less about work",
        rationale: "would show if it's happening",
        measure: { valueKind: "rating", evaluation: "none" },
      },
    });
    const t = parseTurn(raw, { model: "m", modality: null });
    expect(t.suggestion).not.toHaveProperty("measure");
  });
});

describe("the prompt", () => {
  it("names the lens when one is chosen, and says what it does not do", () => {
    const p = buildTurnPrompt({
      session: session(),
      personText: "time is slipping by",
      lean: "cognitive",
      previousQuestions: [],
    });
    expect(p).toContain("COGNITIVE");
    expect(p).toMatch(/Do not tell them a thought is true or false/);
  });

  it("says it is not therapy and not a therapist", () => {
    const p = buildTurnPrompt({
      session: session(),
      personText: "x",
      lean: null,
      previousQuestions: [],
    });
    expect(p).toMatch(/NOT a\b[\s\S]*therapist/);
    expect(p).toMatch(/NOT therapy/);
  });

  it("carries forward questions already asked, so a turn cannot circle", () => {
    const p = buildTurnPrompt({
      session: session(),
      personText: "x",
      lean: null,
      previousQuestions: ["What did you notice?"],
    });
    expect(p).toContain("do not repeat these");
    expect(p).toContain("What did you notice?");
  });

  it("asks for a routine bundle alongside goal/habit when suggestions are on", () => {
    const p = buildTurnPrompt({
      session: session(),
      personText: "x",
      lean: null,
      previousQuestions: [],
    });
    expect(p).toContain('"goal" | "habit" | "routine"');
    expect(p).toMatch(/they decide how many habits it holds/);
  });

  it("drops the suggestion schema and tells the model not to propose one when off", () => {
    const p = buildTurnPrompt({
      session: session(),
      personText: "x",
      lean: null,
      previousQuestions: [],
      suggestionsOff: true,
    });
    expect(p).not.toContain('"kind": "goal"');
    expect(p).toMatch(/Never propose a goal, habit, or routine this turn/);
  });

  it("omits the personal context block entirely when there is none", () => {
    const p = buildTurnPrompt({
      session: session(),
      personText: "x",
      lean: null,
      previousQuestions: [],
      personalContext: null,
    });
    expect(p).not.toContain("WHAT THIS PERSON HAS RECORDED");
  });
});
