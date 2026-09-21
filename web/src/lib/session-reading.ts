/**
 * A model's real reading of one session, through one lens — the prompt, the
 * output shape, and the validator that stands between the model and the
 * person. Same shape as `counsellor-turn.ts`, deliberately: gate in code,
 * pure prompt builder, strict parse/validate that throws rather than trims,
 * no scripted fallback (silence is a legitimate answer here — the caller's
 * "not run" empty state is already honest, unlike a counsellor turn that
 * cannot just say nothing).
 *
 * The one rule specific to this surface: every `quote` must be an exact
 * substring of the transcript actually being read. A hallucinated quote —
 * something that sounds plausible but was never said — is worse here than
 * anywhere else in the app, because this whole feature's claim to honesty
 * rests on "you can check every observation against your own words."
 *
 * Pure module: no fetch, no store. The call lives in the route.
 */

import { CLINICAL, LICENCE, VERDICT, distressInTurn } from "./counsellor-turn";
import { MODALITIES, modalityById, type ModalityId, type ModalityObservation } from "./session-analysis";

/** A transcript this short cannot honestly be "read" — there is nothing to
 *  find a pattern in, and a model asked to anyway will invent one. */
export const MIN_TRANSCRIPT_CHARS = 120;
/** A bundle longer than this is padding, not insight. */
const MAX_OBSERVATIONS = 4;
const MAX_QUESTIONS = 2;

export class ReadingRejected extends Error {
  readonly rule: string;
  constructor(rule: string, message: string) {
    super(message);
    this.name = "ReadingRejected";
    this.rule = rule;
  }
}

export interface ReadingOutput {
  observations: ModalityObservation[];
  questions: string[];
  limits: string;
}

/** Reasons a reading is refused before any model is ever asked. */
export type ReadingGate = "distress" | "too_short" | "unknown_modality";

/** True when the pre-check in code should stop this before it reaches a
 *  model — same D4 shape as `distressInTurn`: checked on the person's own
 *  words, never delegated to the thing being gated. */
export function readingGateFor(transcriptText: string, modalityId: string): ReadingGate | null {
  if (!modalityById(modalityId)) return "unknown_modality";
  if (distressInTurn(transcriptText)) return "distress";
  if (transcriptText.trim().length < MIN_TRANSCRIPT_CHARS) return "too_short";
  return null;
}

export function buildReadingPrompt(input: {
  transcriptText: string;
  modalityId: ModalityId;
  goal?: string | null;
}): string {
  const modality = modalityById(input.modalityId);
  const lens = modality
    ? `Work through the ${modality.label.toUpperCase()} lens: ${modality.blurb}`
    : "";

  return [
    "You are reading back a transcript of ONE self-reflection session, through",
    "one lens. You are NOT a therapist, NOT a doctor, and this is NOT therapy or",
    "diagnosis. Never say or imply otherwise.",
    "",
    lens,
    "",
    ...(input.goal
      ? [
          `The person said this would make the session worth their time: "${input.goal}". ` +
            "Use it only for context, never to judge whether they achieved it.",
          "",
        ]
      : []),
    "Return ONLY a JSON object, no prose around it:",
    "{",
    `  "observations": [ { "text": string, "quote": string } ],  // at most ${MAX_OBSERVATIONS}`,
    `  "questions": [ string ],  // at most ${MAX_QUESTIONS}, phrased as open questions, never conclusions`,
    '  "limits": string  // ONE sentence: what THIS LENS specifically cannot see about THIS session',
    "}",
    "",
    "Hard rules — output breaking any of these is discarded entirely:",
    "- Every \"quote\" must be an EXACT substring copied from the transcript below.",
    "  Do not paraphrase into a quote. If you cannot find a real quote for an",
    "  observation, drop the observation.",
    "- \"text\" describes what was SAID, never what the person IS. No diagnosis,",
    "  no clinical or disorder language, no describing a personality or condition.",
    "- No praise, no scoring, no telling them how they are doing.",
    "- No treatment advice, no claim of any qualification.",
    "- \"limits\" is required and specific to this session — not a generic disclaimer.",
    "- If there is truly nothing this lens can say about this transcript, return",
    '  { "observations": [], "questions": [], "limits": "..." } — an empty list is',
    "  a legitimate, honest answer. Do not invent an observation to fill it.",
    "",
    "The transcript, this person's own words:",
    input.transcriptText.trim(),
  ].join("\n");
}

/** Parse raw model output into a validated reading. Throws on anything off. */
export function parseReading(
  raw: string,
  ctx: { transcriptText: string },
): ReadingOutput {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) throw new ReadingRejected("shape", "no JSON object in the output");
  let obj: unknown;
  try {
    obj = JSON.parse(m[0]);
  } catch (e) {
    throw new ReadingRejected("shape", `not valid JSON: ${(e as Error).message}`);
  }
  const r = (obj ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const transcript = ctx.transcriptText;

  const rawObs = Array.isArray(r.observations) ? r.observations : [];
  const observations: ModalityObservation[] = [];
  for (const o of rawObs.slice(0, MAX_OBSERVATIONS * 2)) {
    if (!o || typeof o !== "object") continue;
    const rec = o as Record<string, unknown>;
    const text = str(rec.text);
    const quote = str(rec.quote);
    if (!text || !quote) continue;
    // The one check this whole feature stands on: a quote that was not
    // actually said is worse than no observation at all.
    if (!transcript.includes(quote)) continue;
    if (CLINICAL.test(text) || LICENCE.test(text) || VERDICT.test(text)) {
      throw new ReadingRejected("clinical", `disallowed language in an observation: "${text}"`);
    }
    observations.push({ text, quote });
    if (observations.length >= MAX_OBSERVATIONS) break;
  }

  const rawQuestions = Array.isArray(r.questions) ? r.questions : [];
  const questions = rawQuestions
    .map((q) => str(q))
    .filter(Boolean)
    .slice(0, MAX_QUESTIONS);
  for (const q of questions) {
    if (CLINICAL.test(q) || LICENCE.test(q) || VERDICT.test(q)) {
      throw new ReadingRejected("clinical", `disallowed language in a question: "${q}"`);
    }
  }

  const limits = str(r.limits);
  if (!limits) throw new ReadingRejected("limits", "no stated limits");
  if (CLINICAL.test(limits) || LICENCE.test(limits) || VERDICT.test(limits)) {
    throw new ReadingRejected("clinical", `disallowed language in limits: "${limits}"`);
  }

  // Every real observation was dropped (bad quotes, or the model gave
  // nothing usable) but the model still claimed something — that is not
  // the same as the model honestly returning an empty list, and is
  // rejected rather than shown as a thin result.
  if (rawObs.length > 0 && observations.length === 0) {
    throw new ReadingRejected("no_valid_quotes", "no observation's quote matched the transcript");
  }

  return { observations, questions, limits };
}

export { MODALITIES };
