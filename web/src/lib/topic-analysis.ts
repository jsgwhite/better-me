/**
 * Cross-session topic aggregation — the "how often / when" layer.
 *
 * Takes the per-session `TopicExtraction`s and rolls them up: how many
 * sessions each topic appeared in, which ones, its mention total, the quotes
 * that anchor it. Pure and hand-tested.
 *
 * Scaffold limitation, stated so nobody mistakes it for the real thing:
 * topics are matched across sessions by *normalised label string*. "the clock"
 * and "checking the clock" are two topics here. Real semantic clustering is a
 * later phase (it needs embeddings — P5).
 */

import type { TopicExtraction } from "./topic-extraction";

export interface AggregatedTopic {
  label: string;
  /** summed `mentions` across every session it appears in */
  totalMentions: number;
  /** session ordinals it appeared in, ascending, de-duplicated */
  sessionOrdinals: number[];
  /** = sessionOrdinals.length */
  sessionCount: number;
  firstSeenOrdinal: number;
  lastSeenOrdinal: number;
  /** highest salience it reached in any single session */
  peakSalience: number;
  quotes: { ordinal: number; quote: string }[];
}

export interface TopicAnalysis {
  /** all topics, sorted by sessionCount desc then totalMentions desc */
  topics: AggregatedTopic[];
  /** topics that surfaced in 2+ sessions */
  recurring: AggregatedTopic[];
  /** n — sessions that actually had an extraction run */
  sessionsAnalysed: number;
  /**
   * WHICH sessions were analysed, by ordinal.
   *
   * The count alone leaves the reader unable to tell whether a topic is absent
   * from session 6 or merely unanalysed — the unrecorded-vs-zero mistake, at
   * the level of the whole series. Naming them closes that gap.
   */
  analysedOrdinals: number[];
  /** N — sessions in the intervention (the honest denominator) */
  sessionsTotal: number;
}

export interface AggregateOptions {
  sessionsTotal: number;
  /**
   * map a TopicExtraction.sessionId to its 1-based ordinal in the series.
   * 0 means "not a session in this series": that extraction is skipped, so
   * sample extractions can never be counted against sessions the person
   * actually had.
   */
  ordinalOf: (sessionId: string) => number;
}

function normalise(label: string): string {
  return label.trim().toLowerCase().replace(/\s+/g, " ");
}

export function aggregateTopics(
  extractions: TopicExtraction[],
  opts: AggregateOptions,
): TopicAnalysis {
  const byLabel = new Map<string, AggregatedTopic>();
  const seenSessions = new Set<string>();

  for (const ex of extractions) {
    const ordinal = opts.ordinalOf(ex.sessionId);
    if (ordinal < 1) continue;
    seenSessions.add(ex.sessionId);

    for (const t of ex.topics) {
      const key = normalise(t.label);
      const existing = byLabel.get(key);
      if (!existing) {
        byLabel.set(key, {
          label: t.label.trim(),
          totalMentions: t.mentions,
          sessionOrdinals: [ordinal],
          sessionCount: 1,
          firstSeenOrdinal: ordinal,
          lastSeenOrdinal: ordinal,
          peakSalience: t.salience,
          quotes: [{ ordinal, quote: t.quote }],
        });
      } else {
        existing.totalMentions += t.mentions;
        if (!existing.sessionOrdinals.includes(ordinal)) {
          existing.sessionOrdinals.push(ordinal);
        }
        existing.sessionCount = existing.sessionOrdinals.length;
        existing.firstSeenOrdinal = Math.min(existing.firstSeenOrdinal, ordinal);
        existing.lastSeenOrdinal = Math.max(existing.lastSeenOrdinal, ordinal);
        existing.peakSalience = Math.max(existing.peakSalience, t.salience);
        existing.quotes.push({ ordinal, quote: t.quote });
      }
    }
  }

  const topics = [...byLabel.values()];
  for (const t of topics) t.sessionOrdinals.sort((a, b) => a - b);
  topics.sort(
    (a, b) =>
      b.sessionCount - a.sessionCount || b.totalMentions - a.totalMentions,
  );

  return {
    topics,
    recurring: topics.filter((t) => t.sessionCount >= 2),
    sessionsAnalysed: seenSessions.size,
    analysedOrdinals: [...seenSessions]
      .map((id) => opts.ordinalOf(id))
      .sort((a, b) => a - b),
    sessionsTotal: opts.sessionsTotal,
  };
}

/**
 * Whether a topic's recurrence may be drawn as a connecting line rather than
 * just marks. Mirrors `metric-chart.tsx`: a line through two points asserts a
 * trajectory two observations cannot support. Below three appearances we show
 * the marks and withhold the line.
 */
export function canDrawRecurrenceLine(topic: AggregatedTopic): boolean {
  return topic.sessionCount >= 3;
}

/** "topics from n = 3 of 6 sessions analysed" — the honesty caption. */
export function analysisCaption(a: TopicAnalysis): string {
  return `topics from n = ${a.sessionsAnalysed} of ${a.sessionsTotal} sessions analysed`;
}

/** The sessions with no extraction, by ordinal — the gap in the map. */
export function unanalysedOrdinals(a: TopicAnalysis): number[] {
  const done = new Set(a.analysedOrdinals);
  const all: number[] = [];
  for (let n = 1; n <= a.sessionsTotal; n += 1) if (!done.has(n)) all.push(n);
  return all;
}

/**
 * "sessions 1, 3 and 6 have no extraction" — or null when every session has
 * one, in which case there is no gap worth a sentence.
 */
export function unanalysedSentence(a: TopicAnalysis): string | null {
  const missing = unanalysedOrdinals(a);
  if (missing.length === 0) return null;
  const list =
    missing.length === 1
      ? String(missing[0])
      : `${missing.slice(0, -1).join(", ")} and ${missing[missing.length - 1]}`;
  return `${missing.length === 1 ? "session" : "sessions"} ${list} ${
    missing.length === 1 ? "has" : "have"
  } no extraction, so nothing from ${
    missing.length === 1 ? "it" : "them"
  } can appear above.`;
}
