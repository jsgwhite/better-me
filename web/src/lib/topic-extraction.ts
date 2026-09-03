/**
 * Topic extraction — the first step of transcript analysis.
 *
 * A transcript (segments with millisecond offsets) goes to a model; the model
 * returns the handful of things the person actually talked about, each anchored
 * to a verbatim quote and a timestamp. This file owns the *contract*: the
 * prompt (as code), the output schema, and a strict parser. The model call
 * itself — a `POST /api/analyse-transcript` route — is NOT built yet (planned
 * in `docs/PLAN-SESSION-WORKFLOW.md` phase 3); fixtures stand in for it today.
 *
 * Design rules, each with a test:
 *  - Topics are the SPEAKER'S OWN FRAMING, quoted — never a clinical label
 *    applied to the person ("rumination disorder"). The prompt says so and the
 *    parser rejects output that looks diagnostic.
 *  - A non-empty transcript has topics. `topics: []` is an extraction failure,
 *    not a valid "nothing to say" — the parser throws, loudly, like
 *    `parseWhisperJson`.
 *  - Every topic carries `firstMentionMs` so a later view can place it on a
 *    timeline. No timestamp => the row is unusable => reject.
 *
 * Pure module: no fetch, no React.
 */

export interface TranscriptSegmentLite {
  /** ms offset from the start of the audio */
  from: number;
  to: number;
  text: string;
}

export interface ExtractedTopic {
  /** Short, in the speaker's own words. e.g. "the Thursday deadline". */
  label: string;
  /** 0..1 — how central this was to *this* transcript. */
  salience: number;
  /** ms offset of the segment where it first comes up. */
  firstMentionMs: number;
  /** How many distinct times the speaker returns to it. >= 1. */
  mentions: number;
  /** A short verbatim quote from the transcript that anchors the topic. */
  quote: string;
}

export interface TopicExtraction {
  sessionId: string;
  /** id of the transcript this was run on */
  sourceTranscriptId: string;
  topics: ExtractedTopic[];
  /** which model produced this (for the honesty panel / routing log) */
  model: string;
  /** ISO 8601 */
  extractedAt: string;
}

export class TopicExtractionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TopicExtractionError";
  }
}

const MAX_LABEL_LEN = 70;
const MAX_TOPICS = 8;

/**
 * Words that would mean the model is labelling the *person* clinically rather
 * than naming what they talked about. `S6` in the e2e gates forbids this in
 * session content; the parser enforces it at the source.
 */
const CLINICAL_MARKERS =
  /\b(disorder|diagnos|patholog|comorbid|the patient|symptomatic|pathogenic)\b/i;

/**
 * Build the extraction prompt for one transcript. Exported so a test can pin
 * its contract (mentions the schema, the verbatim-quote rule, the
 * no-clinical-labels rule) and so the route has one source for it.
 */
export function buildTopicExtractionPrompt(
  segments: TranscriptSegmentLite[],
): string {
  const numbered = segments
    .map((s) => `[${s.from}-${s.to}ms] ${s.text.trim()}`)
    .join("\n");

  return [
    "You extract the topics a person talked about in a short spoken reflection.",
    "This is a self-reflection tool, not therapy. You are NOT diagnosing or",
    "describing the person — only naming what they discussed, in their own words.",
    "",
    "Return ONLY a JSON object, no prose, of this exact shape:",
    "{",
    '  "topics": [',
    "    {",
    '      "label": string,          // <= 70 chars, the speaker\'s own framing, e.g. "the Thursday deadline"',
    '      "salience": number,       // 0..1, how central to THIS reflection',
    '      "firstMentionMs": number, // the [from] ms of the segment where it first appears',
    '      "mentions": number,       // integer >= 1, distinct times they return to it',
    '      "quote": string           // a short verbatim span copied from the transcript',
    "    }",
    "  ]",
    "}",
    "",
    "Rules:",
    `- At most ${MAX_TOPICS} topics. Fewer is fine. Order by salience, highest first.`,
    "- label and quote must use the speaker's words. Do not invent clinical terms",
    "  (no 'disorder', 'rumination pattern', 'the patient'). Name the thing, not a syndrome.",
    "- quote must be an exact substring of the transcript text below.",
    "- firstMentionMs must be one of the segment start offsets shown in brackets.",
    "",
    "Transcript:",
    numbered,
  ].join("\n");
}

interface ParseContext {
  sessionId: string;
  sourceTranscriptId: string;
  model: string;
  /**
   * The transcript's real segment start offsets. When non-empty, every
   * `firstMentionMs` must be one of them — a model that invents a timestamp
   * off the end of the clip is rejected rather than placed nowhere. Pass `[]`
   * to skip the check (e.g. re-validating an already-trusted fixture).
   */
  segmentStarts: number[];
}

/**
 * Parse and validate a model's raw extraction output into a `TopicExtraction`.
 * `raw` may be a JSON string or an already-parsed object. Throws
 * `TopicExtractionError` on anything malformed — a half-valid extraction is
 * worse than a clean failure the caller can retry.
 */
export function parseTopicExtraction(
  raw: string | unknown,
  ctx: ParseContext,
): TopicExtraction {
  let obj: unknown = raw;
  if (typeof raw === "string") {
    // models sometimes wrap JSON in ``` fences or a sentence
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) {
      throw new TopicExtractionError("no JSON object found in model output");
    }
    try {
      obj = JSON.parse(match[0]);
    } catch (e) {
      throw new TopicExtractionError(
        `model output is not valid JSON: ${(e as Error).message}`,
      );
    }
  }

  if (!obj || typeof obj !== "object" || !Array.isArray((obj as { topics?: unknown }).topics)) {
    throw new TopicExtractionError("missing `topics` array");
  }
  const rawTopics = (obj as { topics: unknown[] }).topics;
  if (rawTopics.length === 0) {
    throw new TopicExtractionError(
      "extraction returned no topics — a non-empty transcript has topics; treat this as a run to retry",
    );
  }

  const seen = new Set<string>();
  const topics: ExtractedTopic[] = [];

  for (const t of rawTopics) {
    if (!t || typeof t !== "object") {
      throw new TopicExtractionError("a topic entry is not an object");
    }
    const rec = t as Record<string, unknown>;
    const label = typeof rec.label === "string" ? rec.label.trim() : "";
    const quote = typeof rec.quote === "string" ? rec.quote.trim() : "";
    const salience = Number(rec.salience);
    const firstMentionMs = Number(rec.firstMentionMs);
    const mentions = Number(rec.mentions);

    if (label.length === 0 || label.length > MAX_LABEL_LEN) {
      throw new TopicExtractionError(`bad topic label: ${JSON.stringify(rec.label)}`);
    }
    if (CLINICAL_MARKERS.test(label) || CLINICAL_MARKERS.test(quote)) {
      throw new TopicExtractionError(
        `topic "${label}" uses clinical/diagnostic language; extraction names topics, not conditions`,
      );
    }
    if (!Number.isFinite(salience) || salience < 0 || salience > 1) {
      throw new TopicExtractionError(`salience out of range for "${label}": ${rec.salience}`);
    }
    if (!Number.isInteger(firstMentionMs) || firstMentionMs < 0) {
      throw new TopicExtractionError(`bad firstMentionMs for "${label}": ${rec.firstMentionMs}`);
    }
    if (
      ctx.segmentStarts.length > 0 &&
      !ctx.segmentStarts.includes(firstMentionMs)
    ) {
      throw new TopicExtractionError(
        `firstMentionMs ${firstMentionMs} for "${label}" is not a real segment offset`,
      );
    }
    if (!Number.isInteger(mentions) || mentions < 1) {
      throw new TopicExtractionError(`bad mentions for "${label}": ${rec.mentions}`);
    }
    if (quote.length === 0) {
      throw new TopicExtractionError(`topic "${label}" has no anchoring quote`);
    }

    const key = label.toLowerCase();
    if (seen.has(key)) continue; // silently drop an exact-duplicate label
    seen.add(key);

    topics.push({ label, salience, firstMentionMs, mentions, quote });
  }

  // Sort by salience BEFORE the cap, so a model that returns more than
  // MAX_TOPICS out of order does not lose its most salient ones to truncation.
  topics.sort((a, b) => b.salience - a.salience);
  if (topics.length > MAX_TOPICS) {
    topics.length = MAX_TOPICS;
  }

  return {
    sessionId: ctx.sessionId,
    sourceTranscriptId: ctx.sourceTranscriptId,
    topics,
    model: ctx.model,
    extractedAt: new Date().toISOString(),
  };
}
