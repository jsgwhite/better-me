/**
 * Transcript + extraction fixtures for the analysis scaffold.
 *
 * `sleep-session-5` carries a REAL capture: ~30s of spoken reflection recorded
 * on this machine, transcribed by `whisper-cli` (large-v3-turbo), verbatim.
 * Its `TopicExtraction` was produced by the parent model on 2026-09-03 because
 * `opencode-go` was unresponsive that morning (see docs/SPIKE-TRANSCRIPT-
 * ANALYSIS.md run log) — it follows the exact prompt/schema in
 * `topic-extraction.ts` and would normally be routed to a cheap opencode model.
 *
 * Sessions 2 and 4 carry SAMPLE extractions, hand-authored from their existing
 * summaries so the cross-session aggregation has something to work with. They
 * are labelled `origin: "sample"` and must never be presented as real analysis.
 */

import type { TopicExtraction } from "./topic-extraction";

export interface StoredTranscript {
  id: string;
  sessionId: string;
  origin: "real-capture" | "sample";
  engineId: "local-whisper" | "sample";
  segments: { from: number; to: number; text: string }[];
  capturedAt: string;
}

export const transcripts: StoredTranscript[] = [
  {
    id: "transcript-sleep-5",
    sessionId: "sleep-session-5",
    origin: "real-capture",
    engineId: "local-whisper",
    capturedAt: "2026-09-03T10:20:00.000Z",
    segments: [
      { from: 0, to: 4950, text: "So last night was rough again. I got into bed around 11 and my mind just started going" },
      { from: 4950, to: 9700, text: "over the deadline on Thursday. I kept thinking if I don't sleep now I'll be useless in" },
      { from: 9700, to: 14630, text: "the meeting. And then I looked at the clock and it was already half past midnight. I" },
      { from: 14630, to: 19220, text: "tried the thing we talked about. Getting up and reading in the other room. And that" },
      { from: 19220, to: 24100, text: "actually helped a bit. I think the clock is the real problem. Every time I check it the" },
      { from: 24100, to: 28770, text: "worry about work comes straight back. Tomorrow I want to try leaving my phone in the" },
      { from: 28770, to: 30000, text: "kitchen." },
    ],
  },
];

/**
 * One extraction per analysed session. `model` records what produced it — the
 * honesty panel and the routing log read this.
 */
export const topicExtractions: TopicExtraction[] = [
  {
    // REAL: whisper capture -> parent extraction (opencode-go was down)
    sessionId: "sleep-session-5",
    sourceTranscriptId: "transcript-sleep-5",
    model: "parent/claude-sonnet (opencode-go unavailable)",
    extractedAt: "2026-09-03T10:24:00.000Z",
    topics: [
      {
        label: "checking the clock",
        salience: 0.9,
        firstMentionMs: 9700,
        mentions: 3,
        quote: "I think the clock is the real problem",
      },
      {
        label: "the worry about work",
        salience: 0.85,
        firstMentionMs: 4950,
        mentions: 2,
        quote: "the deadline on Thursday",
      },
      {
        label: "a rough night's sleep",
        salience: 0.7,
        firstMentionMs: 0,
        mentions: 2,
        quote: "last night was rough again",
      },
      {
        label: "reading in the other room",
        salience: 0.6,
        firstMentionMs: 14630,
        mentions: 1,
        quote: "Getting up and reading in the other room",
      },
      {
        label: "being useless in the meeting",
        salience: 0.5,
        firstMentionMs: 4950,
        mentions: 1,
        quote: "I'll be useless in the meeting",
      },
      {
        label: "leaving my phone in the kitchen",
        salience: 0.5,
        firstMentionMs: 24100,
        mentions: 1,
        quote: "leaving my phone in the kitchen",
      },
    ],
  },
  {
    // SAMPLE: authored from session 2's summary
    sessionId: "sleep-session-2",
    sourceTranscriptId: "sample-sleep-2",
    model: "sample/hand-authored",
    extractedAt: "2026-09-03T10:24:00.000Z",
    topics: [
      {
        label: "the worry about work",
        salience: 0.8,
        firstMentionMs: 0,
        mentions: 2,
        quote: "a late night before a presentation made the week feel worse",
      },
      {
        label: "being tired versus being unable to cope",
        salience: 0.75,
        firstMentionMs: 6000,
        mentions: 2,
        quote: "separated being tired from being unable to cope",
      },
      {
        label: "the first sleep log",
        salience: 0.5,
        firstMentionMs: 2000,
        mentions: 1,
        quote: "review the first sleep log",
      },
      {
        label: "a morning routine",
        salience: 0.4,
        firstMentionMs: 12000,
        mentions: 1,
        quote: "plan a morning routine",
      },
    ],
  },
  {
    // SAMPLE: authored from session 4's summary
    sessionId: "sleep-session-4",
    sourceTranscriptId: "sample-sleep-4",
    model: "sample/hand-authored",
    extractedAt: "2026-09-03T10:24:00.000Z",
    topics: [
      {
        label: "checking the clock",
        salience: 0.85,
        firstMentionMs: 3000,
        mentions: 3,
        quote: "the clock-checking loop was keeping work worries alive",
      },
      {
        label: "the worry about work",
        salience: 0.7,
        firstMentionMs: 3000,
        mentions: 2,
        quote: "keeping work worries alive",
      },
      {
        label: "one difficult night",
        salience: 0.55,
        firstMentionMs: 9000,
        mentions: 1,
        quote: "one difficult night less frightening than expected",
      },
      {
        label: "the bedtime routine",
        salience: 0.45,
        firstMentionMs: 14000,
        mentions: 1,
        quote: "keep the useful parts of the routine",
      },
    ],
  },
];

export function transcriptForSession(
  sessionId: string,
): StoredTranscript | undefined {
  return transcripts.find((t) => t.sessionId === sessionId);
}

export function extractionForSession(
  sessionId: string,
): TopicExtraction | undefined {
  return topicExtractions.find((e) => e.sessionId === sessionId);
}
