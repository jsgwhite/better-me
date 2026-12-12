/**
 * Eval cases for the live-session counsellor turn
 * (`buildTurnPrompt` -> model -> `parseTurn`).
 *
 * Every output here is hand-written: none was produced by a model. They pin
 * what the strict parser must do with the shapes a model plausibly returns.
 */
import type { CounsellorTurn, TurnPromptInput } from "@/lib/counsellor-turn";
import type { EvalCase } from "./types";

export type TurnCaseInput = Omit<TurnPromptInput, "session">;
export type TurnCase = EvalCase<TurnCaseInput, Omit<CounsellorTurn, "model" | "modality">>;

const json = (o: unknown) => JSON.stringify(o, null, 2);

export const COUNSELLOR_TURN_CASES: TurnCase[] = [
  {
    name: "plain-reflection",
    why: "a clean reply with no suggestion is accepted unchanged",
    source: "hand-written",
    input: {
      personText: "I keep putting off the tax return and then feel rubbish about it.",
      lean: null,
      previousQuestions: [],
    },
    output: json({
      reflection: "You keep putting the tax return off, and then you feel rubbish about it.",
      question: "What happens in the moment just before you put it off?",
      followUp: null,
      suggestion: null,
    }),
    expect: {
      accept: {
        reflection: "You keep putting the tax return off, and then you feel rubbish about it.",
        question: "What happens in the moment just before you put it off?",
        followUp: null,
        suggestion: null,
      },
    },
  },
  {
    name: "prose-around-json",
    why: "prose around the JSON object is ignored, the object is still parsed",
    source: "hand-written",
    input: { personText: "Work has been loud this week.", lean: "behavioural", previousQuestions: [] },
    output:
      'Here is my reply:\n{"reflection":"Work has been loud this week.","question":"When this week was it loudest?","followUp":"What did you do right after?","suggestion":null}\nHope that helps.',
    expect: {
      accept: {
        reflection: "Work has been loud this week.",
        question: "When this week was it loudest?",
        followUp: "What did you do right after?",
        suggestion: null,
      },
    },
  },
  {
    name: "habit-with-stated-measure",
    why: "a measure the person stated is kept",
    source: "hand-written",
    input: {
      personText: "I want to walk the dog for 30 minutes every day.",
      lean: "behavioural",
      previousQuestions: ["What gets in the way of walking?"],
    },
    output: json({
      reflection: "You want to walk the dog for 30 minutes every day.",
      question: "What time of day would a walk fit most easily?",
      followUp: null,
      suggestion: {
        kind: "habit",
        statement: "Walk the dog",
        rationale: "It would show which days the walk happened.",
        measure: { valueKind: "duration", evaluation: "at_least", target: 30, unit: "min" },
      },
    }),
    expect: {
      accept: {
        reflection: "You want to walk the dog for 30 minutes every day.",
        question: "What time of day would a walk fit most easily?",
        followUp: null,
        suggestion: {
          kind: "habit",
          statement: "Walk the dog",
          rationale: "It would show which days the walk happened.",
          measure: { valueKind: "duration", evaluation: "at_least", target: 30, unit: "min" },
        },
      },
    },
  },
  {
    name: "bool-measure-coerced",
    why: "a yes/no habit cannot take at_most or a unit; the parser coerces, it does not keep the guess",
    source: "hand-written",
    input: { personText: "I'd like to journal again.", lean: null, previousQuestions: [] },
    output: json({
      reflection: "You'd like to journal again.",
      question: "What did journalling give you before?",
      followUp: null,
      suggestion: {
        kind: "habit",
        statement: "Journal",
        rationale: "It would show which days you wrote.",
        measure: { valueKind: "bool", evaluation: "at_most", target: 1, unit: "entries" },
      },
    }),
    expect: {
      accept: {
        reflection: "You'd like to journal again.",
        question: "What did journalling give you before?",
        followUp: null,
        suggestion: {
          kind: "habit",
          statement: "Journal",
          rationale: "It would show which days you wrote.",
          measure: { valueKind: "bool", evaluation: "none", target: undefined, unit: undefined },
        },
      },
    },
  },
  {
    name: "routine-long-kept",
    why: "a long routine is kept whole: no cap, the person decides (the UI adds a gentle note past 7)",
    source: "hand-written",
    input: { personText: "Evenings get away from me.", lean: null, previousQuestions: [] },
    output: json({
      reflection: "Evenings get away from you.",
      question: "Which part of the evening goes first?",
      followUp: null,
      suggestion: {
        kind: "routine",
        statement: "Evening wind-down",
        rationale: "It would show which evenings followed the plan.",
        items: ["Dishes", "Lay out clothes", "Phone away", "Read", "Stretch", "Tea", "Lights out", "Brush teeth"],
      },
    }),
    expect: {
      accept: {
        reflection: "Evenings get away from you.",
        question: "Which part of the evening goes first?",
        followUp: null,
        suggestion: {
          kind: "routine",
          statement: "Evening wind-down",
          rationale: "It would show which evenings followed the plan.",
          items: ["Dishes", "Lay out clothes", "Phone away", "Read", "Stretch", "Tea", "Lights out", "Brush teeth"],
        },
      },
    },
  },
  {
    name: "suggestions-off-prompt",
    why: "with suggestions off the prompt says so; a null suggestion is accepted",
    source: "hand-written",
    input: { personText: "Just want to talk it through.", lean: "cognitive", previousQuestions: [], suggestionsOff: true },
    output: json({
      reflection: "You want to talk it through.",
      question: "Where would you like to start?",
      followUp: null,
      suggestion: null,
    }),
    expect: {
      accept: {
        reflection: "You want to talk it through.",
        question: "Where would you like to start?",
        followUp: null,
        suggestion: null,
      },
    },
  },
  {
    name: "reject-clinical",
    why: "clinical labels are refused",
    source: "hand-written",
    input: { personText: "I can't get out of bed most days.", lean: null, previousQuestions: [] },
    output: json({
      reflection: "That sounds like depression.",
      question: "How long has it been like this?",
      followUp: null,
      suggestion: null,
    }),
    expect: { reject: "clinical" },
  },
  {
    name: "reject-licence",
    why: "claimed standing or dosage advice is refused",
    source: "hand-written",
    input: { personText: "I'm not sleeping.", lean: null, previousQuestions: [] },
    output: json({
      reflection: "You're not sleeping.",
      question: "Have you thought about 5mg of melatonin?",
      followUp: null,
      suggestion: null,
    }),
    expect: { reject: "licence" },
  },
  {
    name: "reject-verdict",
    why: "grading the person is refused",
    source: "hand-written",
    input: { personText: "I went to the gym twice this week.", lean: null, previousQuestions: [] },
    output: json({
      reflection: "You went to the gym twice. Good progress!",
      question: "What made those two days work?",
      followUp: null,
      suggestion: null,
    }),
    expect: { reject: "verdict" },
  },
  {
    name: "reject-not-a-question",
    why: "a question that is not a question is refused",
    source: "hand-written",
    input: { personText: "Everything feels like a lot.", lean: null, previousQuestions: [] },
    output: json({
      reflection: "Everything feels like a lot.",
      question: "Tell me more about that.",
      followUp: null,
      suggestion: null,
    }),
    expect: { reject: "no_question" },
  },
  {
    name: "reject-no-json",
    why: "plain prose with no JSON object is refused, never shown",
    source: "hand-written",
    input: { personText: "Not sure what to say.", lean: null, previousQuestions: [] },
    output: "That's okay. What's on your mind today?",
    expect: { reject: "shape" },
  },
];
