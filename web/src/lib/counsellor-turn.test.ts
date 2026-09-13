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

  it("does not trip on ordinary difficulty", () => {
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

  it("drops a suggestion with an unknown kind rather than inventing one", () => {
    const raw = JSON.stringify({
      reflection: "ok",
      question: "what next?",
      suggestion: { kind: "medication", statement: "x", rationale: "y" },
    });
    expect(parseTurn(raw, { model: "m", modality: null }).suggestion).toBeNull();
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
