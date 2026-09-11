/**
 * The timeline — one flat event stream behind `/artefacts` (docs/UI-ARTEFACTS.md §2).
 *
 * Sessions, artefacts, transcripts and logged days all become `TimelineEvent`s
 * keyed on a calendar day, so the calendar view and the list view read from one
 * sorted list rather than four fixture modules.
 *
 * Pure — no React, no `Date.now()`, no fixtures imported. The page passes the
 * arrays in. All the counting, grouping and grid arithmetic lives here so it is
 * unit-tested instead of scattered through JSX.
 *
 * Deliberately NOT here: any function that looks at whether two days are
 * adjacent. There is no consecutive-day logic in this feature by design
 * (docs/UI-ARTEFACTS.md §4) and its absence is meant to be grep-able.
 */

import type { CbtArtefact } from "./cbt";
import { artefactTitle } from "./cbt";
import type { Entry } from "./measurements";

/** Structural subset of a CBT session — avoids importing the fixture module. */
export interface SessionLike {
  id: string;
  ordinal: number;
  date: string;
  status: "complete" | "in_progress" | "abandoned";
  moodBefore: number | null;
  moodAfter: number | null;
  summary: string;
  artefactIds: string[];
  transcriptStatus: "none" | "recorded" | "transcribed";
  /**
   * Real clock times, or null. A seeded session has no true time of day, so it
   * stays null and the UI omits it — never a dash standing in for a time that
   * was never recorded.
   */
  startedAt?: string | null;
  endedAt?: string | null;
  /**
   * The structured CBT phase, for sessions that have one. A live session has
   * "open"/"closed" and no rubric behind it, so the detail screen shows the
   * phase rail only when the phase is a real SESSION_PHASES id.
   */
  phase?: string | null;
  agenda?: string[];
}

/** Structural subset of a stored transcript. */
export interface TranscriptLike {
  id: string;
  sessionId: string;
  capturedAt: string;
  engineId: string;
  segments: { from: number; to: number; text: string }[];
}

export type TimelineEvent =
  | {
      kind: "session";
      on: string;
      id: string;
      ordinal: number;
      status: SessionLike["status"];
      moodBefore: number | null;
      moodAfter: number | null;
      summary: string;
      transcriptStatus: SessionLike["transcriptStatus"];
      artefactCount: number;
    }
  | {
      kind: "artefact";
      on: string;
      id: string;
      artefactKind: CbtArtefact["kind"];
      title: string;
      headline: string;
      /** the session that produced it, or null when nothing claims it */
      sessionId: string | null;
      sessionOrdinal: number | null;
    }
  | {
      kind: "transcript";
      on: string;
      id: string;
      sessionId: string;
      sessionOrdinal: number | null;
      durationMs: number;
      text: string;
      engineId: string;
    }
  | {
      kind: "log";
      on: string;
      id: string;
      /** every metric with an entry that day — logged or skipped */
      metricIds: string[];
    };

export interface Timeline {
  /** ascending by day; within a day: session, artefact, transcript, log */
  events: TimelineEvent[];
  /** null when there is nothing at all — never a guessed date */
  firstOn: string | null;
  lastOn: string | null;
  /** every "YYYY-MM" from firstOn to lastOn inclusive, contiguous */
  months: string[];
}

/** One glyph per artefact kind. The legend, the cells, the list and the tests
 *  all read this, so they cannot drift apart. */
export const ARTEFACT_GLYPH: Record<
  CbtArtefact["kind"],
  { glyph: string; label: string }
> = {
  thought_record: { glyph: "◫", label: "Thought record" },
  behavioural_experiment: { glyph: "⚗", label: "Behavioural experiment" },
  activity_log: { glyph: "◷", label: "Activity log" },
  downward_arrow: { glyph: "↓", label: "Downward arrow" },
  cost_benefit: { glyph: "⚖", label: "Cost-benefit" },
};

export const ARTEFACT_KINDS = Object.keys(ARTEFACT_GLYPH) as CbtArtefact["kind"][];

const KIND_ORDER: Record<TimelineEvent["kind"], number> = {
  session: 0,
  artefact: 1,
  transcript: 2,
  log: 3,
};

const day = (iso: string) => iso.slice(0, 10);

/** Truncate on a word boundary, never mid-word. */
export function truncateWords(text: string, max = 80): string {
  const t = text.trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > max * 0.5 ? cut.slice(0, lastSpace) : cut).trimEnd() + "…";
}

/** One line describing an artefact, for hover cards and list rows. */
export function artefactHeadline(a: CbtArtefact): string {
  switch (a.kind) {
    case "thought_record":
      return `“${truncateWords(a.automaticThought)}”`;
    case "behavioural_experiment":
      return (
        truncateWords(a.prediction) + (a.outcome === null ? " · not run yet" : "")
      );
    case "activity_log":
      return `${truncateWords(a.activity)} · ${a.dayPart}`;
    case "downward_arrow":
      return (
        `“${truncateWords(a.startingThought)}”` +
        (a.coreBeliefReached === null ? " · not reached yet" : "")
      );
    case "cost_benefit":
      return truncateWords(a.subject);
    default: {
      const exhaustive: never = a;
      return exhaustive;
    }
  }
}

export interface BuildTimelineInput {
  sessions: SessionLike[];
  artefacts: CbtArtefact[];
  transcripts: TranscriptLike[];
  entries: Entry[];
}

export function buildTimeline(input: BuildTimelineInput): Timeline {
  const { sessions, artefacts, transcripts, entries } = input;

  // reverse lookup: artefact id -> the session that lists it
  const ownerOf = new Map<string, SessionLike>();
  for (const s of sessions) {
    for (const aid of s.artefactIds) ownerOf.set(aid, s);
  }
  const sessionById = new Map(sessions.map((s) => [s.id, s]));

  const events: TimelineEvent[] = [];

  for (const s of sessions) {
    events.push({
      kind: "session",
      on: day(s.date),
      id: s.id,
      ordinal: s.ordinal,
      status: s.status,
      moodBefore: s.moodBefore,
      moodAfter: s.moodAfter,
      summary: s.summary,
      transcriptStatus: s.transcriptStatus,
      artefactCount: s.artefactIds.length,
    });
  }

  for (const a of artefacts) {
    const owner = ownerOf.get(a.id) ?? null;
    events.push({
      kind: "artefact",
      on: day(a.createdAt),
      id: a.id,
      artefactKind: a.kind,
      title: artefactTitle(a),
      headline: artefactHeadline(a),
      sessionId: owner?.id ?? null,
      sessionOrdinal: owner?.ordinal ?? null,
    });
  }

  for (const t of transcripts) {
    const owner = sessionById.get(t.sessionId) ?? null;
    events.push({
      kind: "transcript",
      on: day(t.capturedAt),
      id: t.id,
      sessionId: t.sessionId,
      sessionOrdinal: owner?.ordinal ?? null,
      durationMs: t.segments.at(-1)?.to ?? 0,
      text: t.segments
        .map((s) => s.text.trim())
        .join(" ")
        .trim(),
      engineId: t.engineId,
    });
  }

  // One log event per DAY, not per entry — a day with seven metrics logged is
  // one thing that happened, not seven.
  const metricsByDay = new Map<string, string[]>();
  for (const e of entries) {
    const list = metricsByDay.get(e.observedOn);
    if (list) {
      if (!list.includes(e.metricId)) list.push(e.metricId);
    } else {
      metricsByDay.set(e.observedOn, [e.metricId]);
    }
  }
  for (const [on, metricIds] of metricsByDay) {
    events.push({ kind: "log", on, id: `log-${on}`, metricIds });
  }

  events.sort(
    (a, b) =>
      a.on.localeCompare(b.on) ||
      KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
      a.id.localeCompare(b.id),
  );

  const firstOn = events[0]?.on ?? null;
  const lastOn = events[events.length - 1]?.on ?? null;

  return { events, firstOn, lastOn, months: monthsBetween(firstOn, lastOn) };
}

/** Contiguous "YYYY-MM" list, inclusive. Empty when either bound is missing. */
export function monthsBetween(
  firstOn: string | null,
  lastOn: string | null,
): string[] {
  if (!firstOn || !lastOn) return [];
  const out: string[] = [];
  let y = Number(firstOn.slice(0, 4));
  let m = Number(firstOn.slice(5, 7));
  const endY = Number(lastOn.slice(0, 4));
  const endM = Number(lastOn.slice(5, 7));
  while (y < endY || (y === endY && m <= endM)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

export function eventsOn(t: Timeline, isoDay: string): TimelineEvent[] {
  return t.events.filter((e) => e.on === isoDay);
}

export function eventsInMonth(t: Timeline, yyyyMm: string): TimelineEvent[] {
  return t.events.filter((e) => e.on.startsWith(yyyyMm));
}

/** Events grouped by day, for the calendar to read once per render. */
export function eventsByDay(t: Timeline): Map<string, TimelineEvent[]> {
  const m = new Map<string, TimelineEvent[]>();
  for (const e of t.events) {
    const list = m.get(e.on);
    if (list) list.push(e);
    else m.set(e.on, [e]);
  }
  return m;
}

/**
 * Which month the calendar opens on: the one holding the most events, ties
 * breaking toward the more recent.
 *
 * NOT the month of `today` (which may be empty, as September is in the
 * fixtures) and NOT the month of the last event (a single stray transcript
 * dated after everything else would open on a near-blank page). Derived from
 * the data, so there is no magic constant to drift.
 */
export function defaultMonth(t: Timeline, today: string): string {
  if (t.months.length === 0) return today.slice(0, 7);
  let best = t.months[0];
  let bestCount = -1;
  for (const m of t.months) {
    const n = eventsInMonth(t, m).length;
    if (n >= bestCount) {
      best = m;
      bestCount = n;
    }
  }
  return best;
}

export interface CalendarCell {
  /** ISO day */
  on: string;
  /** false for the leading/trailing days borrowed from adjacent months */
  inMonth: boolean;
}

/**
 * The month laid out as weeks of 7, Monday first, including the adjacent-month
 * days needed to square off the grid. Pure arithmetic, kept out of the
 * component so the layout is testable.
 */
export function monthGrid(yyyyMm: string): CalendarCell[][] {
  const year = Number(yyyyMm.slice(0, 4));
  const month = Number(yyyyMm.slice(5, 7)); // 1-based
  const first = new Date(Date.UTC(year, month - 1, 1));
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  // Monday-first index: JS getUTCDay() is 0=Sun
  const lead = (first.getUTCDay() + 6) % 7;

  const total = Math.ceil((lead + daysInMonth) / 7) * 7;
  const weeks: CalendarCell[][] = [];
  for (let i = 0; i < total; i++) {
    const d = new Date(first);
    d.setUTCDate(d.getUTCDate() + (i - lead));
    const on = d.toISOString().slice(0, 10);
    const cell: CalendarCell = { on, inMonth: on.startsWith(yyyyMm) };
    if (i % 7 === 0) weeks.push([]);
    weeks[weeks.length - 1].push(cell);
  }
  return weeks;
}

/** "August 2026" */
export function monthLabel(yyyyMm: string): string {
  return new Date(yyyyMm + "-01T00:00:00Z").toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** "August" — for the prev/next nav, where the year is usually redundant. */
export function monthShortLabel(yyyyMm: string): string {
  return new Date(yyyyMm + "-01T00:00:00Z").toLocaleDateString("en-GB", {
    month: "long",
    timeZone: "UTC",
  });
}

/** "18 Aug" */
export function dayLabel(isoDay: string): string {
  return new Date(isoDay + "T00:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

/** The step before/after a month in the timeline's own range, or null. */
export function siblingMonths(
  t: Timeline,
  yyyyMm: string,
): { prev: string | null; next: string | null } {
  const i = t.months.indexOf(yyyyMm);
  if (i === -1) return { prev: null, next: null };
  return {
    prev: t.months[i - 1] ?? null,
    next: t.months[i + 1] ?? null,
  };
}
