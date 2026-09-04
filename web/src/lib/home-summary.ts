/**
 * The home overview, computed once (docs/UI-HOME.md §5).
 *
 * Every count the `/` route shows, plus every "is this absent or is it a real
 * zero" decision, lives here so the honesty rules are unit-tested rather than
 * scattered through JSX. Pure — no React, no fixtures imported, no `Date.now()`.
 * The page passes in the fixture arrays and "today"; this returns numbers and
 * the words that must sit next to them.
 *
 * Rules it enforces (the same ones G-D1 / G-D3 enforce on the charts):
 *   - a number is only rendered with its denominator or its date
 *   - `0` is only produced where zero is a real observation over a known set;
 *     where the data is absent the field is `null`, and the page renders "—"
 */

import type { Entry } from "./measurements";
import { analysisCaption, type AggregatedTopic, type TopicAnalysis } from "./topic-analysis";

/** Structural subset of a CBT session — avoids importing the fixture module. */
export interface SessionLike {
  ordinal: number;
  date: string; // ISO, sorts chronologically as a string
  status: "complete" | "in_progress" | "abandoned";
}

export interface GoalLike {
  metricId: string | null;
}

export interface HomeSummary {
  logging: {
    /** distinct calendar days with any entry inside the window */
    daysWithAnyEntry: number;
    /** the denominator — always rendered next to `daysWithAnyEntry` */
    windowDays: number;
    /** most recent day with an entry, or null when there are none */
    lastLoggedOn: string | null;
    todayHasEntry: boolean;
  };
  sessions: {
    total: number;
    analysed: number;
    /** null when there are no sessions — never a guessed date */
    firstOn: string | null;
    lastOn: string | null;
    openCount: number;
  };
  goals: { total: number; withMeasure: number };
  /** recurring topics (>= 2 sessions), already sorted, capped */
  recurring: AggregatedTopic[];
  /** topics that appeared in exactly one session — counted, not promoted */
  singleSessionCount: number;
  /** analysisCaption(analysis) — "topics from n = 3 of 6 sessions analysed" */
  caption: string;
}

export const HOME_WINDOW_DAYS = 30;
export const MAX_RECURRING_ON_HOME = 5;

function dayMs(iso: string): number {
  return new Date(iso + "T00:00:00Z").getTime();
}

export interface HomeSummaryInput {
  entries: Entry[];
  today: string;
  sessions: SessionLike[];
  goals: GoalLike[];
  analysis: TopicAnalysis;
  windowDays?: number;
}

export function homeSummary(input: HomeSummaryInput): HomeSummary {
  const { entries, today, sessions, goals, analysis } = input;
  const windowDays = input.windowDays ?? HOME_WINDOW_DAYS;

  // ---- logging ----
  const end = dayMs(today);
  const start = end - (windowDays - 1) * 86_400_000;
  const inWindow = new Set<string>();
  let lastLoggedOn: string | null = null;
  for (const e of entries) {
    if (e.state !== "logged" && e.state !== "skipped") continue;
    if (!lastLoggedOn || e.observedOn > lastLoggedOn) lastLoggedOn = e.observedOn;
    const t = dayMs(e.observedOn);
    if (t >= start && t <= end) inWindow.add(e.observedOn);
  }

  // ---- sessions ----
  const dates = sessions.map((s) => s.date).sort();
  const sessionsSummary = {
    total: sessions.length,
    analysed: analysis.sessionsAnalysed,
    firstOn: dates[0] ?? null,
    lastOn: dates[dates.length - 1] ?? null,
    openCount: sessions.filter((s) => s.status === "in_progress").length,
  };

  // ---- goals ----
  const goalsSummary = {
    total: goals.length,
    withMeasure: goals.filter((g) => g.metricId !== null).length,
  };

  // ---- recurring topics ----
  const recurring = analysis.recurring.slice(0, MAX_RECURRING_ON_HOME);
  const singleSessionCount = analysis.topics.filter(
    (t) => t.sessionCount === 1,
  ).length;

  return {
    logging: {
      daysWithAnyEntry: inWindow.size,
      windowDays,
      lastLoggedOn,
      todayHasEntry: inWindow.has(today),
    },
    sessions: sessionsSummary,
    goals: goalsSummary,
    recurring,
    singleSessionCount,
    caption: analysisCaption(analysis),
  };
}

/** "29 of the last 30 days" — the days tile's main line. */
export function daysLoggedLine(s: HomeSummary["logging"]): string {
  if (s.daysWithAnyEntry === 0) {
    return `nothing logged in the last ${s.windowDays} days`;
  }
  return `${s.daysWithAnyEntry} of the last ${s.windowDays} days`;
}

/** "21 Jul – 25 Aug" from two ISO dates, or "" when either is missing. */
export function dateSpan(firstOn: string | null, lastOn: string | null): string {
  if (!firstOn || !lastOn) return "";
  const fmt = (iso: string) =>
    new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
  return firstOn === lastOn ? fmt(firstOn) : `${fmt(firstOn)} – ${fmt(lastOn)}`;
}
