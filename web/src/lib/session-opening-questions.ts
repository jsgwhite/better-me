/**
 * Model-generated opening questions.
 *
 * session-openers.ts's fixed OPENER_BANK is the honest fallback: cheap,
 * testable, and incapable of inventing a history. This module replaces it,
 * when a model call succeeds, with 2-3 questions grounded in the SAME
 * recurring-topic data the opening bridge is built from — the "phase 5"
 * work that file's own comment already anticipated.
 *
 * Same shape as session-reading.ts: pure prompt-builder, strict parse, a
 * named rejection reason on anything that doesn't hold up. Never a model
 * call the person is blocked on — the route this feeds is called
 * fire-and-forget from the opening screen, and a rejection just means the
 * fixed bank stays showing.
 */
import { CLINICAL, LICENCE, VERDICT } from "./counsellor-turn";

export const MAX_OPENING_QUESTIONS = 3;

export class OpeningQuestionsRejected extends Error {
  readonly rule: string;
  constructor(rule: string, message: string) {
    super(message);
    this.rule = rule;
  }
}

export interface OpeningQuestionsInput {
  isFirstSession: boolean;
  bridgeInvitation: string | null;
  recurringTopics: { label: string; sessionOrdinals: number[]; sessionsTotal: number }[];
  /** the real most recent completed session's own summary, verbatim — the
   *  thing that actually happened, as opposed to recurringTopics, which (for
   *  now) is still fixture-derived demo data. Grounds the questions in
   *  something real even before a genuine topic-extraction pipeline exists. */
  lastSessionSummary?: string | null;
  goal?: string | null;
}

export function buildOpeningQuestionsPrompt(input: OpeningQuestionsInput): string {
  const topicLines =
    input.recurringTopics
      .map(
        (t) =>
          `- "${t.label}" — raised in sessions ${t.sessionOrdinals.join(", ")} of ${t.sessionsTotal} so far`,
      )
      .join("\n") || "(no recurring topics yet)";

  return [
    "You are writing 2-3 short OPENING QUESTIONS for a self-reflection app.",
    "This is NOT therapy, NOT a diagnosis, and you have no licence to give one — no clinical language, no praise, no verdicts on how the person is doing.",
    input.isFirstSession
      ? "This is the person's first session — there is no history to draw on. Write general, welcoming opening questions with no assumed history."
      : `Recurring topics from past sessions, in the person's own words — never claim to know how they feel about them, only that they came up before:\n${topicLines}`,
    input.bridgeInvitation
      ? `An existing bridge line is already shown above these: "${input.bridgeInvitation}". Do not repeat it — write different questions.`
      : "",
    input.lastSessionSummary
      ? `What actually happened, in the person's own words, at their last session:\n"${input.lastSessionSummary}"`
      : "",
    input.goal
      ? `They said this session would be worth their time if: "${input.goal}"`
      : "",
    "Write 2-3 short, open, one-sentence questions a person could tap to start talking. Plain spoken register, not clinical. Prefer grounding them in what actually happened last session (above) when it's given — that's real, specific content, more useful than the general recurring-topic labels. Fall back to the recurring topics, then to general questions, in that order.",
    'Return ONLY a JSON array of strings, no prose around it: ["question 1", "question 2"]',
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function parseOpeningQuestions(raw: string): string[] {
  let parsed: unknown;
  try {
    const match = raw.match(/\[[\s\S]*\]/);
    parsed = JSON.parse(match ? match[0] : raw);
  } catch {
    throw new OpeningQuestionsRejected(
      "not_json",
      "The model's reply was not a JSON array.",
    );
  }
  if (!Array.isArray(parsed) || parsed.some((q) => typeof q !== "string")) {
    throw new OpeningQuestionsRejected("bad_shape", "Expected an array of strings.");
  }

  const questions = (parsed as string[])
    .map((q) => q.trim())
    .filter((q) => q.length > 0 && q.length <= 220)
    .slice(0, MAX_OPENING_QUESTIONS);

  for (const q of questions) {
    if (CLINICAL.test(q) || LICENCE.test(q) || VERDICT.test(q)) {
      throw new OpeningQuestionsRejected(
        "unsafe_language",
        `Rejected a question for disallowed language: "${q}"`,
      );
    }
  }

  if (questions.length === 0) {
    throw new OpeningQuestionsRejected("empty", "No usable questions came back.");
  }
  return questions;
}
