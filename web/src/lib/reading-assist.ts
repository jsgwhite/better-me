/**
 * Assisting with one reading's own text — summarise it, or answer a question
 * about it. Same shape as `session-reading.ts`: gate in code, pure prompt
 * builder, strict parse/validate that throws rather than trims, no scripted
 * fallback. Pure module: no fetch, no store. The call lives in the route.
 *
 * The one rule specific to this surface: the answer must actually be about
 * the reading. A model asked to summarise or answer questions on a short or
 * absent body will invent plausible-sounding content having read nothing —
 * so this is gated on a real body of real length, and the output is rejected
 * if it shares no vocabulary with the source at all (the closest check
 * available without another model call to grade it).
 */

import { CLINICAL, LICENCE, VERDICT } from "./counsellor-turn";

/** A body this short has nothing to summarise or answer from — mirrors
 *  session-reading.ts's MIN_TRANSCRIPT_CHARS for the same reason. */
export const MIN_BODY_CHARS = 120;

export type ReadingAssistMode = "summarise" | "ask";

export class ReadingAssistRejected extends Error {
  readonly rule: string;
  constructor(rule: string, message: string) {
    super(message);
    this.name = "ReadingAssistRejected";
    this.rule = rule;
  }
}

export type ReadingAssistGate = "no_body" | "too_short" | "no_question";

export function readingAssistGateFor(
  body: string | null,
  mode: ReadingAssistMode,
  question?: string,
): ReadingAssistGate | null {
  if (!body || !body.trim()) return "no_body";
  if (body.trim().length < MIN_BODY_CHARS) return "too_short";
  if (mode === "ask" && !question?.trim()) return "no_question";
  return null;
}

export function buildReadingAssistPrompt(input: {
  mode: ReadingAssistMode;
  body: string;
  question?: string;
}): string {
  const task =
    input.mode === "summarise"
      ? "Summarise the piece below in 2-4 sentences. Stick to what it actually says."
      : `Answer this question about the piece below, using only what it actually says: "${input.question}"\n` +
        'If the piece does not address the question, say so plainly rather than guessing.';

  return [
    "You are helping someone reflect on a piece of reading they saved. You are",
    "NOT a therapist and this is NOT therapy or advice. Never say or imply",
    "otherwise.",
    "",
    task,
    "",
    "Return ONLY a JSON object, no prose around it:",
    '{ "text": string }',
    "",
    "Hard rules — output breaking any of these is discarded entirely:",
    "- Base the answer only on the text below. Do not bring in outside claims,",
    "  citations, or facts not present in it.",
    "- No treatment advice, no diagnosis, no claim of any qualification.",
    "",
    "The piece, in full:",
    input.body.trim(),
  ].join("\n");
}

export interface ReadingAssistOutput {
  text: string;
}

export function parseReadingAssist(raw: string, ctx: { body: string }): ReadingAssistOutput {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) throw new ReadingAssistRejected("shape", "no JSON object in the output");
  let obj: unknown;
  try {
    obj = JSON.parse(m[0]);
  } catch (e) {
    throw new ReadingAssistRejected("shape", `not valid JSON: ${(e as Error).message}`);
  }
  const r = (obj ?? {}) as Record<string, unknown>;
  const text = typeof r.text === "string" ? r.text.trim() : "";
  if (!text) throw new ReadingAssistRejected("empty", "no text in the output");
  if (CLINICAL.test(text) || LICENCE.test(text) || VERDICT.test(text)) {
    throw new ReadingAssistRejected("clinical", `disallowed language in the answer: "${text}"`);
  }

  // Loose sanity check that the answer is actually about this piece, not a
  // hallucination having read nothing: it must share at least a few
  // reasonably distinctive words with the source.
  const bodyWords = new Set(
    ctx.body
      .toLowerCase()
      .match(/[a-z]{5,}/g) ?? [],
  );
  const textWords = (text.toLowerCase().match(/[a-z]{5,}/g) ?? []).filter((w) => bodyWords.has(w));
  if (bodyWords.size > 0 && textWords.length === 0) {
    throw new ReadingAssistRejected("unrelated", "the answer shares no vocabulary with the piece");
  }

  return { text };
}
