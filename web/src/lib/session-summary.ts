/**
 * Per-session summary — the async job that runs when a session wraps
 * (docs/UI-SESSION-FLOW.md §4).
 *
 * This file owns the *contract*: the prompt (as code), the output schema, a
 * strict parser, and a deterministic `stubSummary` used in tests/CI and as the
 * fallback when the model call does not return. The model call lives in
 * `src/app/api/session-summary/route.ts`.
 *
 * Rules, each with a test:
 *  - Every topic and thread quotes the PERSON'S OWN WORDS — a `quote` that is
 *    not a substring of the transcript is rejected.
 *  - No clinical / diagnostic language about the person (`S6`).
 *  - The goal is carried verbatim and never scored. The summary states, it
 *    does not evaluate: no "met", no "you achieved", no praise.
 *  - `incomplete` sessions are summarised but labelled "ended early".
 *
 * Pure module: no fetch, no React.
 */

import type { LiveSession } from "./live-session";
import { personTranscript } from "./live-session";
import { sessionType } from "./session-setup";

export const SUMMARY_SCHEMA_VERSION = 1;

export interface SummaryTopic {
  /** short, the person's own framing */
  label: string;
  /** an exact span copied from one of the person's turns */
  quote: string;
}

export interface RecurringNote {
  label: string;
  sessionIds: number[];
  sessionCount: number;
  sessionsTotal: number;
}

export interface SessionSummary {
  sessionId: string;
  createdAt: string;
  /** which model produced it, or "stub" */
  model: string;
  version: number;
  incomplete: boolean;
  forToday: {
    type: string;
    goal: string | null;
    closingNote: string | null;
  };
  topics: SummaryTopic[];
  /** 1–2 items, phrased as questions */
  openThreads: string[];
  /** topics from this session that also recurred across earlier sessions */
  recurrence: RecurringNote[];
}

export class SessionSummaryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SessionSummaryError";
  }
}

const CLINICAL = /\b(disorder|diagnos|patholog|comorbid|the patient|symptomatic|pathogenic)\b/i;
const MAX_TOPICS = 6;
const MAX_THREADS = 2;

export interface SummaryInput {
  session: LiveSession;
  /** recurring topics from cross-session analysis, for the "before" section */
  recurringTopics: { label: string; sessionOrdinals: number[]; sessionsTotal: number }[];
  /**
   * The person's own recorded goals and direction, from `personalContext`.
   *
   * Optional and often absent: the stub path never has it, and a person with
   * nothing written down gets null rather than a block full of "none". When
   * present it shapes WHICH topics surface first — never what is claimed.
   */
  personalContext?: string | null;
}

/** Recurring topics whose label also appears (loose match) in this session. */
function recurrenceFor(input: SummaryInput): RecurringNote[] {
  const hay = personTranscript(input.session).toLowerCase();
  return input.recurringTopics
    .filter((t) => {
      const key = t.label.toLowerCase().replace(/^the\s+/, "");
      return hay.includes(key);
    })
    .map((t) => ({
      label: t.label,
      sessionIds: [...t.sessionOrdinals],
      sessionCount: t.sessionOrdinals.length,
      sessionsTotal: t.sessionsTotal,
    }));
}

function forToday(session: LiveSession) {
  return {
    type: sessionType(session.setup.type).label,
    goal: session.setup.goal,
    closingNote: session.closingNote,
  };
}

/**
 * The prompt sent to the model. Exported so a test can pin its contract and
 * the route has one source for it.
 */
export function buildSummaryPrompt(input: SummaryInput): string {
  const turns = input.session.turns
    .filter((t) => t.speaker === "person")
    .map((t, i) => `[${i + 1}] ${t.text.trim()}`)
    .join("\n");

  const goalLine = input.session.setup.goal
    ? `The person said this would make the session worth their time: "${input.session.setup.goal}". ` +
      `Use it ONLY to decide which topics to surface first. Do NOT judge whether they achieved it or evaluate them against it.`
    : "No goal was set for this session.";

  return [
    "You write a short, plain summary of ONE self-reflection session. Not therapy.",
    "You are NOT diagnosing or describing the person — only naming what they said, in their words.",
    goalLine,
    "",
    // Their own record, if any. It informs ORDER, never content: every quote
    // still has to come from this session's turns, and the parser rejects one
    // that does not — so context cannot leak into the output as if it were
    // something they said today.
    ...(input.personalContext ? [input.personalContext, ""] : []),
    "Return ONLY a JSON object, no prose:",
    "{",
    '  "topics": [ { "label": string (<=60 chars, their framing), "quote": string (an EXACT span copied from a numbered turn below) } ],',
    '  "openThreads": [ string ]   // 0-2 items, each phrased as a question, something left unresolved',
    "}",
    "",
    "Rules:",
    `- At most ${MAX_TOPICS} topics, at most ${MAX_THREADS} threads. Fewer is fine.`,
    "- Every quote must be an exact substring of one turn's text.",
    "- No clinical terms (no 'disorder', 'rumination', 'the patient'). No advice. No praise.",
    "- Do not say whether the session went well or whether a goal was met.",
    "- Anything in WHAT THIS PERSON HAS RECORDED is background only. Never quote",
    "  it as something they said in this session, and never comment on progress.",
    "",
    "The person's turns:",
    turns || "(none)",
  ].join("\n");
}

interface ParseCtx {
  session: LiveSession;
  recurringTopics: SummaryInput["recurringTopics"];
  model: string;
}

/** Parse + validate raw model output into a `SessionSummary`. Throws loudly. */
export function parseSessionSummary(
  raw: string | unknown,
  ctx: ParseCtx,
): SessionSummary {
  let obj: unknown = raw;
  if (typeof raw === "string") {
    const m = raw.match(/\{[\s\S]*\}/);
    if (!m) throw new SessionSummaryError("no JSON object in model output");
    try {
      obj = JSON.parse(m[0]);
    } catch (e) {
      throw new SessionSummaryError(`not valid JSON: ${(e as Error).message}`);
    }
  }
  if (!obj || typeof obj !== "object") {
    throw new SessionSummaryError("output is not an object");
  }
  const rec = obj as { topics?: unknown; openThreads?: unknown };
  const transcript = personTranscript(ctx.session);

  const topics: SummaryTopic[] = [];
  for (const t of Array.isArray(rec.topics) ? rec.topics : []) {
    if (!t || typeof t !== "object") continue;
    const r = t as Record<string, unknown>;
    const label = typeof r.label === "string" ? r.label.trim() : "";
    const quote = typeof r.quote === "string" ? r.quote.trim() : "";
    if (!label || label.length > 60) continue;
    if (CLINICAL.test(label) || CLINICAL.test(quote)) {
      throw new SessionSummaryError(`clinical language in "${label}"`);
    }
    if (!quote || !transcript.includes(quote)) {
      throw new SessionSummaryError(`quote for "${label}" is not the person's words`);
    }
    topics.push({ label, quote });
    if (topics.length >= MAX_TOPICS) break;
  }

  const openThreads: string[] = [];
  for (const s of Array.isArray(rec.openThreads) ? rec.openThreads : []) {
    if (typeof s !== "string") continue;
    const t = s.trim();
    if (!t) continue;
    if (CLINICAL.test(t)) throw new SessionSummaryError("clinical language in a thread");
    openThreads.push(t);
    if (openThreads.length >= MAX_THREADS) break;
  }

  return {
    sessionId: ctx.session.id,
    createdAt: new Date().toISOString(),
    model: ctx.model,
    version: SUMMARY_SCHEMA_VERSION,
    incomplete: ctx.session.incomplete,
    forToday: forToday(ctx.session),
    topics,
    openThreads,
    recurrence: recurrenceFor({ session: ctx.session, recurringTopics: ctx.recurringTopics }),
  };
}

/**
 * Deterministic summary with no model. Used in tests/CI (BETTER_ME_SUMMARY_MODE
 * = "stub") and as the fallback when the model call does not return. Labels are
 * the first few words of each turn; nothing is inferred.
 */
export function stubSummary(input: SummaryInput): SessionSummary {
  const personTurns = input.session.turns.filter((t) => t.speaker === "person");
  const topics: SummaryTopic[] = personTurns.slice(0, MAX_TOPICS).map((t) => {
    const words = t.text.trim().split(/\s+/);
    return {
      label: words.slice(0, 6).join(" ") + (words.length > 6 ? "…" : ""),
      quote: t.text.trim(),
    };
  });
  return {
    sessionId: input.session.id,
    createdAt: new Date().toISOString(),
    model: "stub",
    version: SUMMARY_SCHEMA_VERSION,
    incomplete: input.session.incomplete,
    forToday: forToday(input.session),
    topics,
    openThreads: [],
    recurrence: recurrenceFor(input),
  };
}

/**
 * A kept summary read back from the store, checked before it is shown (#65).
 *
 * Returns null for anything that is not a model-written SessionSummary of a
 * version this code understands: a stub (never kept, but refused here too), a
 * missing field, or a future shape. Null makes the page show no model reading,
 * which is true, rather than render a half-understood one.
 */
export function storedSessionSummary(raw: unknown): SessionSummary | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.model !== "string" || !r.model || r.model === "stub") return null;
  if (r.version !== SUMMARY_SCHEMA_VERSION) return null;
  if (typeof r.sessionId !== "string" || typeof r.createdAt !== "string") return null;
  if (typeof r.incomplete !== "boolean") return null;
  const ft = r.forToday as Record<string, unknown> | undefined;
  if (!ft || typeof ft !== "object" || typeof ft.type !== "string") return null;
  const nullableString = (v: unknown) => v === null || typeof v === "string";
  if (!nullableString(ft.goal) || !nullableString(ft.closingNote)) return null;
  if (!Array.isArray(r.topics) || !Array.isArray(r.openThreads) || !Array.isArray(r.recurrence)) {
    return null;
  }
  const topicsOk = r.topics.every(
    (t) =>
      t && typeof t === "object" &&
      typeof (t as SummaryTopic).label === "string" &&
      typeof (t as SummaryTopic).quote === "string",
  );
  const threadsOk = r.openThreads.every((t) => typeof t === "string");
  const recurrenceOk = r.recurrence.every(
    (x) =>
      x && typeof x === "object" &&
      typeof (x as RecurringNote).label === "string" &&
      Array.isArray((x as RecurringNote).sessionIds) &&
      typeof (x as RecurringNote).sessionCount === "number" &&
      typeof (x as RecurringNote).sessionsTotal === "number",
  );
  if (!topicsOk || !threadsOk || !recurrenceOk) return null;
  return raw as SessionSummary;
}
