/**
 * Eval cases for the helper's entity proposal
 * (`buildEntityProposalPrompt` -> model -> `parseEntityProposal`).
 *
 * Every output here is hand-written: none was produced by a model. They pin
 * what the strict parser must do with the shapes a model plausibly returns.
 */
import type { EntityProposal, KnownGoal, KnownHabit } from "@/lib/entity-proposal";
import type { EvalCase } from "./types";

export interface ProposalCaseInput {
  text: string;
  goals: KnownGoal[];
  habits: KnownHabit[];
  todayIso: string;
}
export type ProposalCase = EvalCase<ProposalCaseInput, EntityProposal>;

const json = (o: unknown) => JSON.stringify(o, null, 2);
const TODAY = "2026-03-10";
const GOALS: KnownGoal[] = [{ id: "g_fit", statement: "Get fitter" }];
const HABITS: KnownHabit[] = [{ id: "h_run", name: "Run", valueKind: "duration" }];

export const ENTITY_PROPOSAL_CASES: ProposalCase[] = [
  {
    name: "goal-and-habit-linked-by-ref",
    why: "a new goal may link to a habit proposed in the same answer",
    source: "hand-written",
    input: { text: "I want to read more, maybe a few pages every night.", goals: GOALS, habits: HABITS, todayIso: TODAY },
    output: json({
      items: [
        { ref: "n1", kind: "goal", statement: "Read more", targetDate: null, habitRefs: ["n2"] },
        { ref: "n2", kind: "habit", name: "Read a few pages at night", valueKind: "bool" },
      ],
      questions: [],
    }),
    expect: {
      accept: {
        items: [
          { ref: "n1", kind: "goal", statement: "Read more", targetDate: null, habitRefs: ["n2"] },
          { ref: "n2", kind: "habit", name: "Read a few pages at night", valueKind: "bool" },
        ],
        questions: [],
        notes: [],
      },
    },
  },
  {
    name: "todo-links-existing-goal",
    why: "a todo may link to an existing goal id, and a stated 'tomorrow' date is kept",
    source: "hand-written",
    input: { text: "Book a physio appointment tomorrow for my fitness goal.", goals: GOALS, habits: HABITS, todayIso: TODAY },
    output: json({
      items: [{ ref: "n1", kind: "todo", title: "Book a physio appointment", dueOn: "2026-03-11", goalRef: "g_fit", habitRefs: [] }],
      questions: [],
    }),
    expect: {
      accept: {
        items: [{ ref: "n1", kind: "todo", title: "Book a physio appointment", dueOn: "2026-03-11", goalRef: "g_fit", habitRefs: [] }],
        questions: [],
        notes: [],
      },
    },
  },
  {
    name: "invented-date-dropped",
    why: "a date the person's words do not give is dropped to null and noted",
    source: "hand-written",
    input: { text: "Run a half marathon sometime this year.", goals: GOALS, habits: HABITS, todayIso: TODAY },
    output: json({
      items: [{ ref: "n1", kind: "goal", statement: "Run a half marathon", targetDate: "2026-10-01", habitRefs: ["h_run"] }],
      questions: ["Is there a particular race you have in mind?"],
    }),
    expect: {
      accept: {
        items: [{ ref: "n1", kind: "goal", statement: "Run a half marathon", targetDate: null, habitRefs: ["h_run"] }],
        questions: ["Is there a particular race you have in mind?"],
        notes: ["Left a target date unset: your words did not give that date."],
      },
    },
  },
  {
    name: "only-a-question",
    why: "nothing to propose but a question to ask is accepted",
    source: "hand-written",
    input: { text: "Things have been a bit much.", goals: GOALS, habits: HABITS, todayIso: TODAY },
    output: json({ items: [], questions: ["Is there something specific you'd like to work toward?"] }),
    expect: {
      accept: { items: [], questions: ["Is there something specific you'd like to work toward?"], notes: [] },
    },
  },
  {
    name: "reject-invented-id",
    why: "an id that is neither known nor proposed here is refused",
    source: "hand-written",
    input: { text: "Stretch after every run.", goals: GOALS, habits: HABITS, todayIso: TODAY },
    output: json({
      items: [{ ref: "n1", kind: "todo", title: "Stretch after running", dueOn: null, goalRef: null, habitRefs: ["h_stretch"] }],
      questions: [],
    }),
    expect: { reject: "bad_id" },
  },
  {
    name: "reject-link",
    why: "a URL in any string is refused",
    source: "hand-written",
    input: { text: "Try a couch to 5k plan.", goals: GOALS, habits: HABITS, todayIso: TODAY },
    output: json({
      items: [{ ref: "n1", kind: "todo", title: "Download the plan from https://example.com/c25k", dueOn: null, goalRef: null, habitRefs: [] }],
      questions: [],
    }),
    expect: { reject: "markup" },
  },
  {
    name: "reject-unknown-key",
    why: "a key the schema does not have is refused",
    source: "hand-written",
    input: { text: "Drink more water.", goals: GOALS, habits: HABITS, todayIso: TODAY },
    output: json({
      items: [{ ref: "n1", kind: "habit", name: "Drink water", valueKind: "count", target: 8 }],
      questions: [],
    }),
    expect: { reject: "unknown_key" },
  },
  {
    name: "reject-empty",
    why: "nothing proposed and nothing asked is refused",
    source: "hand-written",
    input: { text: "hmm okay", goals: GOALS, habits: HABITS, todayIso: TODAY },
    output: json({ items: [], questions: [] }),
    expect: { reject: "empty" },
  },
];
