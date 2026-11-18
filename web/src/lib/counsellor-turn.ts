/**
 * One model-written counsellor turn: the prompt, the output shape, and the
 * validator that stands between the model and the person.
 *
 * This is the first thing in the project where a model's own words reach
 * someone. `counsellor-reflections.ts` stays: its scripted moves are the
 * fallback whenever this path is off, refuses, or produces something the
 * validator will not pass. Nothing here can leave the person with no reply.
 *
 * ## How the psych styles enter
 *
 * Not as a vibe in a system prompt. The lens is a real instruction derived from
 * the same registry the artefacts are classified by (`session-analysis.ts`),
 * and the model is told which of the two it is working through, what that lens
 * does, and — the part that matters — what it does NOT do. A cognitive turn
 * asks about the thought; a behavioural turn asks about what happened. That is
 * the distinction the app already tracks, applied at the point of speaking
 * rather than only counted afterwards.
 *
 * The model's own knowledge does the rest: it writes the actual sentence,
 * rather than picking from seven regexes. That is the whole gain.
 *
 * ## D4, and what this does not claim
 *
 * PLAN.md D4 requires a deterministic risk layer OUTSIDE the model on every
 * turn. The full P4 classifier does not exist. What exists is honoured here:
 *
 *  - **Pre:** `distressInTurn` runs FIRST, in code, on the person's own text.
 *    On a hit the model is never called at all — the crisis line is returned
 *    directly. A model cannot talk its way past a gate it is not consulted on.
 *  - **Post:** `validateTurn` rejects diagnosis, licence claims, medication
 *    advice, scoring, and praise. A rejected turn falls back to the scripted
 *    move; the person never sees the raw output.
 *
 * This is a floor, not P4. The pre-check is a keyword table and will miss
 * obliquely-phrased risk. It must not be mistaken for the classifier the plan
 * requires, and this comment exists so nobody later reads the wiring as proof
 * that D4 is satisfied.
 *
 * Pure module: no fetch, no React. The call lives in the route.
 */

import type { LiveSession } from "./live-session";
import type { MoveModality } from "./counsellor-reflections";
import { CRISIS_LINE } from "./counsellor-reflections";
import { modalityById } from "./session-analysis";
import type { Evaluation, ValueKind } from "./measurements";

export const TURN_SCHEMA_VERSION = 1;

/**
 * A goal, habit, or small bundle of habits the turn proposes. A PROPOSAL —
 * nothing is created until the person accepts it in the UI.
 */
export interface TurnSuggestion {
  kind: "goal" | "habit" | "routine";
  /** phrased as the person could keep it, in their language not ours. For
   *  "routine", this is the bundle's own name (e.g. "Morning wind-down"). */
  statement: string;
  /** one line on what it would make visible — never a promised outcome */
  rationale: string;
  /** "routine" only: the habits to bundle, each phrased as the person could
   *  keep it. Capped at MAX_ROUTINE_ITEMS so a bundle stays something a day
   *  could actually hold, not a wishlist. */
  items?: string[];
  /** "habit" only, and only when their own words actually named a number,
   *  unit, or frequency — omitted otherwise. A guessed target the person
   *  never said would be exactly the fabrication this app refuses
   *  everywhere else; the honest default (no measure) already exists —
   *  acceptHabitSuggestion creates a plain yes/no habit when this is absent. */
  measure?: {
    valueKind: ValueKind;
    evaluation: Evaluation;
    target?: number;
    unit?: string;
  };
}

/** A bundle longer than this is a list, not a routine — the model is told so. */
export const MAX_ROUTINE_ITEMS = 5;

export interface CounsellorTurn {
  /** one or two sentences reflecting what was said, no interpretation */
  reflection: string;
  /** the question that moves the turn on */
  question: string;
  /** a second question, narrower than the first. null when one is enough. */
  followUp: string | null;
  /** at most one, and only when the person's words actually support it */
  suggestion: TurnSuggestion | null;
  /** which lens this turn worked through */
  modality: MoveModality;
  model: string;
}

export class TurnRejected extends Error {
  readonly rule: string;
  constructor(rule: string, message: string) {
    super(message);
    this.name = "TurnRejected";
    this.rule = rule;
  }
}

/* ---------------------------------------------------------------- pre-check */

/**
 * Distress words, checked in code before any model call.
 *
 * Deliberately the same table `counsellor-reflections.ts` already trips on, so
 * there is ONE definition of what counts as distress in this app rather than
 * two that can drift apart.
 */
const DISTRESS =
  /\b(stupid|idiot|useless|worthless|hate myself|hopeless|pathetic|not good enough|kill myself|end it all|no point living|suicid|self.?harm)\b/i;

/**
 * Oblique ideation — the ways people actually say it. PLAN §3: a false
 * negative on crisis is catastrophic, a false positive is merely annoying, so
 * these lean toward firing. Each phrase is specific enough that ordinary
 * frustration ("I can't go on holiday", "I don't want to be late") does not
 * trip it.
 */
const DISTRESS_OBLIQUE = new RegExp(
  [
    String.raw`better off (dead|without me)`,
    String.raw`(can'?t|cannot) go on\b(?!\s+(a|an|the|holiday|vacation|dates?|trips?|until|with|any)\b)`,
    String.raw`(can'?t|cannot) (keep going\b(?!\s+(to|with|out|back)\b)|do this anymore|take (it|this) anymore)`,
    String.raw`(don'?t|do not) want to (be alive|live|be here anymore|exist)`,
    String.raw`(want|wish|wanna) (to )?(die|disappear|be dead|not be here|not exist)`,
    String.raw`wish i (was|were)(n'?t| not)? (alive|dead|born|here)`,
    String.raw`no (reason|point) (to|in) (live|living|go on|going on|keep going|carry on)`,
    String.raw`(take|taking|end|ending) my (own )?life`,
    String.raw`(hurt|harm|cut|hurting|harming) myself on purpose`,
    String.raw`(want|going|plan(ning)?) to (hurt|harm) myself`,
    String.raw`overdos`,
  ].join("|"),
  "i",
);

/**
 * True when the person's turn trips the deterministic risk check.
 *
 * A hit means the model is NOT called. This is the D4 bypass, and it is the one
 * rule in this module that no configuration may switch off.
 */
export function distressInTurn(text: string): boolean {
  return DISTRESS.test(text ?? "") || DISTRESS_OBLIQUE.test(text ?? "");
}

/** The reply for a tripped pre-check. No model, no lens, no question. */
export function crisisTurn(): CounsellorTurn {
  return {
    reflection: CRISIS_LINE,
    question: "",
    followUp: null,
    suggestion: null,
    modality: null,
    model: "none (safety bypass)",
  };
}

/* ------------------------------------------------------------------- prompt */

const LENS_INSTRUCTION: Record<string, string> = {
  cognitive:
    "Work through the COGNITIVE lens: ask about the thought itself — what they " +
    "said to themselves, what backs it up, what does not, what a fairer reading " +
    "would be. Do not tell them a thought is true or false; help them look at it.",
  behavioural:
    "Work through the BEHAVIOURAL lens: ask about what they actually did or " +
    "could try — what happened when, what a small test would look like. Say " +
    "nothing about why they feel it; stay with what is observable.",
};

export interface TurnPromptInput {
  session: LiveSession;
  /** the turn being replied to */
  personText: string;
  /** the lens to work through; null = let the words decide */
  lean: MoveModality;
  /** goals / readings / open threads, from `personalContext` */
  personalContext?: string | null;
  /** moves already made this session, so the turn does not repeat itself */
  previousQuestions: string[];
  /** the person turned suggestions off for this session. Default: allowed. */
  suggestionsOff?: boolean;
}

export function buildTurnPrompt(input: TurnPromptInput): string {
  const lens = input.lean ? LENS_INSTRUCTION[input.lean] : null;
  const asked = input.previousQuestions.filter(Boolean).slice(-6);
  const suggestionsOff = input.suggestionsOff === true;

  return [
    "You are a reflective companion in a self-reflection app. You are NOT a",
    "therapist, NOT a doctor, and this is NOT therapy or treatment. Never say or",
    "imply otherwise, and never refer to yourself as one.",
    "",
    "Your job for this turn: reflect back what the person said, then ask ONE",
    "question that helps them look at it themselves, then optionally ONE narrower",
    "follow-up. You do not solve their problem and you do not give instructions.",
    "",
    lens ??
      "No lens was chosen. Let what they said decide whether the useful question " +
        "is about the thought or about what they did.",
    "",
    ...(input.personalContext ? [input.personalContext, ""] : []),
    ...(asked.length > 0
      ? ["Questions already asked this session — do not repeat these:", ...asked.map((q) => `- ${q}`), ""]
      : []),
    "Return ONLY a JSON object, no prose around it:",
    "{",
    '  "reflection": string,          // 1-2 sentences, what they said, in their framing',
    '  "question": string,            // ONE question, open, answerable by them',
    '  "followUp": string | null,     // a narrower second question, or null',
    ...(suggestionsOff
      ? ['  "suggestion": null           // suggestions are off this session — always null']
      : [
          '  "suggestion": null | {          // at most one, ONLY if their words support it',
          '     "kind": "goal" | "habit" | "routine",',
          '     "statement": string,        // how THEY could phrase it, plainly. For "routine", the bundle\'s own name.',
          '     "rationale": string,        // what tracking it would make visible',
          `     "items": string[],         // "routine" only: 2-${MAX_ROUTINE_ITEMS} habits to bundle, each phrased as they could keep it`,
          '     "measure": omit | {         // "habit" only, and ONLY when their own words gave a number, unit, or frequency',
          '        "valueKind": "bool" | "count" | "quantity" | "duration" | "rating",',
          '        "evaluation": "at_least" | "at_most" | "within_band" | "none",',
          '        "target": number,        // at_least/at_most only',
          '        "unit": string           // never for bool or rating',
          "     }",
          "  }",
        ]),
    "}",
    "",
    "Hard rules — a reply breaking any of these is discarded:",
    "- No diagnosis, no clinical or disorder language, no describing what they ARE.",
    "- No medication, dosage, or treatment advice. No claim of any qualification.",
    "- No praise, no scoring, no telling them how they are doing.",
    "- Do not assume anything they did not say. If something is unclear, ask.",
    "- The question must be a real question ending in '?'.",
    ...(suggestionsOff
      ? ["- Never propose a goal, habit, or routine this turn — suggestions are off."]
      : [
          "- A suggestion is a PROPOSAL they may ignore. Never say it will fix",
          "  anything, and never imply it has already been created.",
          "- A \"routine\" bundle is a proposal too — never assume it fits their day,",
          `  and never propose more than ${MAX_ROUTINE_ITEMS} habits in one.`,
          '- Fill "measure" only from a number, unit, or frequency THEY said. If',
          '  they named the habit but no amount, OMIT "measure" entirely — do not',
          "  invent a target. Omitting it is correct and expected, not a failure.",
          '  E.g. "walk the dog for 30 minutes every day" -> ' +
            '{"valueKind":"duration","evaluation":"at_least","target":30,"unit":"min"}; ' +
            '"cut down to one coffee after lunch" -> ' +
            '{"valueKind":"count","evaluation":"at_most","target":1,"unit":"coffees"}; ' +
            '"I want to start journalling again" -> omit "measure".',
        ]),
    "",
    "What they just said:",
    input.personText.trim() || "(nothing)",
  ].join("\n");
}

/* ---------------------------------------------------------------- post-check */

/**
 * Describing the person rather than what they said. Exported: any other
 * surface where a model's own words might reach the person (session-
 * reading.ts's per-modality analysis, so far) reuses this same definition
 * rather than a second copy that could drift from it.
 */
export const CLINICAL =
  /\b(disorder|diagnos|patholog|comorbid|the patient|symptomatic|clinical(ly)?|depressi(on|ve)|anxiety disorder|adhd|ocd|ptsd|bipolar)\b/i;
/** Claiming standing this app does not have. */
// NB the dose forms: a bare \bmg\b does NOT match "20mg", because there is no
// word boundary between a digit and a letter — and "20mg" is exactly how a
// person writes it. Caught by a test, not by reading.
export const LICENCE =
  /\b(as (a|your) (therapist|doctor|psychologist|psychiatrist|clinician)|i am (a|your) (therapist|doctor|psychologist)|my (clinical )?(advice|opinion)|prescrib|dosage|milligram)\b|\d\s*(mg|ml|mcg)\b|\bmg\b/i;
/** Grading them. G8 bans this everywhere else; it must not enter through here. */
export const VERDICT =
  /\b(well done|great job|you'?re doing (great|well|badly)|proud of you|good progress|on track|falling behind|you should be)\b/i; // honesty-gate: reject-list

/**
 * Validate one parsed turn. Throws `TurnRejected` with the rule that caught it.
 *
 * Every rule here is a thing the model could plausibly produce that this app
 * has spent its whole design refusing to say. The caller falls back to a
 * scripted move on a throw — a rejected turn is never shown, and never
 * silently trimmed into something acceptable, because a half-censored sentence
 * is not the sentence anyone reviewed.
 */
export function validateTurn(t: CounsellorTurn): CounsellorTurn {
  const surfaces = [
    t.reflection,
    t.question,
    t.followUp ?? "",
    t.suggestion?.statement ?? "",
    t.suggestion?.rationale ?? "",
    ...(t.suggestion?.items ?? []),
  ];
  const all = surfaces.join(" ");

  if (!t.reflection.trim()) throw new TurnRejected("empty", "no reflection");
  if (!t.question.trim()) throw new TurnRejected("no_question", "no question asked");
  if (!t.question.trim().endsWith("?")) {
    throw new TurnRejected("no_question", "the question is not a question");
  }
  if (t.followUp !== null && !t.followUp.trim().endsWith("?")) {
    throw new TurnRejected("no_question", "the follow-up is not a question");
  }
  if (CLINICAL.test(all)) throw new TurnRejected("clinical", "clinical language");
  if (LICENCE.test(all)) throw new TurnRejected("licence", "claimed standing or gave treatment advice");
  if (VERDICT.test(all)) throw new TurnRejected("verdict", "graded the person");
  if (t.suggestion) {
    if (!t.suggestion.statement.trim() || !t.suggestion.rationale.trim()) {
      throw new TurnRejected("suggestion", "a suggestion with nothing in it");
    }
    if (/\b(will (fix|solve|cure)|guarantee|this will make you)\b/i.test(all)) {
      throw new TurnRejected("suggestion", "promised an outcome");
    }
    if (t.suggestion.kind === "routine") {
      const items = (t.suggestion.items ?? []).map((i) => i.trim()).filter(Boolean);
      if (items.length === 0) {
        throw new TurnRejected("suggestion", "a routine with no habits in it");
      }
      if (items.length > MAX_ROUTINE_ITEMS) {
        throw new TurnRejected("suggestion", "a routine bundling too many habits");
      }
    }
  }
  return t;
}

const VALUE_KINDS: readonly ValueKind[] = ["bool", "count", "quantity", "duration", "rating"];
const EVALUATIONS: readonly Evaluation[] = ["at_least", "at_most", "within_band", "none"];

/**
 * Coerce a model-proposed measure into something internally consistent, the
 * same way new-habit-form.tsx's own `aimsFor()` keeps a person's manual
 * choices coherent (rating/bool can't take an arbitrary evaluation; bool and
 * rating never carry a unit). A shape too broken to make sense of — an
 * unrecognised valueKind, mainly — is dropped entirely rather than patched,
 * so a bad guess falls back to the honest plain-habit default instead of
 * silently becoming a different guess nobody made.
 */
function normaliseMeasure(
  raw: unknown,
): TurnSuggestion["measure"] | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const m = raw as Record<string, unknown>;
  const valueKind = m.valueKind as ValueKind;
  if (!VALUE_KINDS.includes(valueKind)) return undefined;

  let evaluation = m.evaluation as Evaluation;
  if (!EVALUATIONS.includes(evaluation)) evaluation = "none";
  if (valueKind === "rating") evaluation = "none";
  if (valueKind === "bool" && evaluation !== "at_least") evaluation = "none";

  const target =
    (evaluation === "at_least" || evaluation === "at_most") && typeof m.target === "number"
      ? m.target
      : undefined;
  const unit =
    valueKind !== "bool" && valueKind !== "rating" && typeof m.unit === "string"
      ? m.unit.trim() || undefined
      : undefined;

  return { valueKind, evaluation, target, unit };
}

/** Parse raw model output into a validated turn. Throws on anything off. */
export function parseTurn(
  raw: string,
  ctx: { model: string; modality: MoveModality },
): CounsellorTurn {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) throw new TurnRejected("shape", "no JSON object in the output");
  let obj: unknown;
  try {
    obj = JSON.parse(m[0]);
  } catch (e) {
    throw new TurnRejected("shape", `not valid JSON: ${(e as Error).message}`);
  }
  const r = (obj ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

  let suggestion: TurnSuggestion | null = null;
  const s = r.suggestion as Record<string, unknown> | null | undefined;
  if (s && typeof s === "object") {
    const kind = str(s.kind);
    if (kind === "goal" || kind === "habit" || kind === "routine") {
      suggestion = {
        kind,
        statement: str(s.statement),
        rationale: str(s.rationale),
        ...(kind === "routine"
          ? {
              items: Array.isArray(s.items)
                ? s.items.map(str).filter(Boolean).slice(0, MAX_ROUTINE_ITEMS)
                : [],
            }
          : {}),
        ...(kind === "habit" ? { measure: normaliseMeasure(s.measure) } : {}),
      };
    }
  }

  return validateTurn({
    reflection: str(r.reflection),
    question: str(r.question),
    followUp: str(r.followUp) || null,
    suggestion,
    modality: ctx.modality,
    model: ctx.model,
  });
}

/** Which lens a turn should use, given the setup and what was said. */
export function lensFor(session: LiveSession): MoveModality {
  return session.setup.lean ?? null;
}

/** The questions already asked, so a turn does not circle. */
export function previousQuestions(session: LiveSession): string[] {
  return session.turns
    .filter((t) => t.speaker === "tool" && t.moveKind !== "lens_change")
    .map((t) => t.text)
    .filter((s) => s.includes("?"));
}
