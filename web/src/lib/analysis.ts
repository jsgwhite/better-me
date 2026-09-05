/**
 * The analysis engine (docs/PROPOSAL-ANALYSIS.md).
 *
 * Every number the Analysis view shows is computed here, in a pure tested
 * module. The optional model layer is handed `Finding` objects, never raw
 * rows, so it cannot invent a statistic — and the screen renders perfectly
 * well with no model at all, which is the default.
 *
 * The rules this module exists to enforce:
 *
 *  - A finding carries its own `n`. There is no way to render one without it.
 *  - Below a floor, a finding is not produced at all rather than produced
 *    quietly ("too-little" is a real outcome, and a stated one).
 *  - A null result is a finding. "Deep work has not moved" is information;
 *    omitting it implies there was no data.
 *  - Nothing here says "you should". The screen reports; the person decides.
 *  - A co-occurrence is never phrased as a cause. Both group sizes are stated
 *    and the sentence says so in as many words.
 */

import { verdictFor, type Entry, type Goal, type Metric } from "./measurements";
import type { TopicAnalysis } from "./topic-analysis";
import type { SessionLike } from "./timeline";

export type Confidence = "clear" | "weak";

export type FindingKind =
  | "trend"
  | "flat"
  | "goal"
  | "cooccurrence"
  | "topic"
  | "session-mood"
  | "coverage";

export interface Finding {
  id: string;
  kind: FindingKind;
  /** the strongest true statement, no softening */
  headline: string;
  /** the numbers behind it */
  detail: string;
  /** the sample this rests on — always rendered */
  n: number;
  confidence: Confidence;
  /** 0..1, ordering only */
  salience: number;
  metricId?: string;
}

export interface Analysis {
  findings: Finding[];
  /** the window every metric finding was computed over */
  windowDays: number;
  firstOn: string | null;
  lastOn: string | null;
  /** how many metrics had too little data to say anything about */
  skippedMetrics: string[];
}

/** Below this many logged days a metric gets no trend finding at all. */
export const TREND_MIN_N = 8;
/** Below this, either side of a co-occurrence split is not worth reporting. */
export const SPLIT_MIN_N = 5;
/** Relative change under this reads as "has not moved". */
export const FLAT_THRESHOLD = 0.05;
/** Sessions rated at both ends, below which mood says nothing. */
export const MOOD_MIN_N = 3;
/** At most this many co-occurrence findings, strongest first. */
export const MAX_COOCCURRENCE = 2;

const round = (n: number, dp = 1) => Number(n.toFixed(dp));
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / (xs.length || 1);

function unitOf(m: Metric): string {
  return m.unit ? ` ${m.unit}` : "";
}

/** Logged, valued entries for a metric, oldest first. */
function series(entries: Entry[], metricId: string): Entry[] {
  return entries
    .filter(
      (e) =>
        e.metricId === metricId && e.state === "logged" && e.value !== undefined,
    )
    .sort((a, b) => a.observedOn.localeCompare(b.observedOn));
}

/** "up"/"down"/"level" against the metric's own direction of interest. */
function directionWord(m: Metric, delta: number): string {
  if (delta > 0) return "up";
  if (delta < 0) return "down";
  return "level";
}

export interface AnalyseInput {
  metrics: Metric[];
  entries: Entry[];
  goals: Goal[];
  sessions: SessionLike[];
  topics: TopicAnalysis;
}

export function analyse(input: AnalyseInput): Analysis {
  const { metrics, entries, goals, sessions, topics } = input;
  const findings: Finding[] = [];
  const skippedMetrics: string[] = [];

  const days = [...new Set(entries.map((e) => e.observedOn))].sort();
  const firstOn = days[0] ?? null;
  const lastOn = days[days.length - 1] ?? null;
  const windowDays = days.length;

  // ---- trend / flat, one per numeric metric -------------------------------
  for (const m of metrics) {
    if (m.valueKind === "bool") continue;
    const pts = series(entries, m.id);
    if (pts.length < TREND_MIN_N) {
      if (pts.length > 0) skippedMetrics.push(m.name);
      continue;
    }
    const mid = Math.floor(pts.length / 2);
    const a = mean(pts.slice(0, mid).map((e) => e.value!));
    const b = mean(pts.slice(mid).map((e) => e.value!));
    const delta = b - a;
    const rel = a === 0 ? Math.abs(delta) : Math.abs(delta) / Math.abs(a);
    const detail =
      `${round(a, 2)} → ${round(b, 2)}${unitOf(m)} ` +
      `across ${pts.length} logged days, first half against second.`;

    if (rel < FLAT_THRESHOLD) {
      findings.push({
        id: `flat-${m.id}`,
        kind: "flat",
        metricId: m.id,
        // A null result stated as a result. Silence would read as "no data".
        headline: `${m.name} has not moved.`,
        detail,
        n: pts.length,
        confidence: "clear",
        salience: 0.45,
      });
    } else {
      findings.push({
        id: `trend-${m.id}`,
        kind: "trend",
        metricId: m.id,
        headline: `${m.name} is ${directionWord(m, delta)}.`,
        detail:
          detail +
          (rel < 0.12
            ? " That is a small difference; it is reported because it is the direction, not because it is a result."
            : ""),
        n: pts.length,
        confidence: rel < 0.12 ? "weak" : "clear",
        salience: Math.min(1, 0.55 + rel),
      });
    }
  }

  // ---- against a goal that has a measure ----------------------------------
  for (const g of goals) {
    if (!g.metricId) continue; // deliberately unmeasured goals are never scored
    const m = metrics.find((x) => x.id === g.metricId);
    if (!m) continue;
    const pts = series(entries, m.id);
    if (pts.length < TREND_MIN_N) continue;
    const met = pts.filter((e) => verdictFor(m, e) === "met").length;
    findings.push({
      id: `goal-${g.id}`,
      kind: "goal",
      metricId: m.id,
      headline: `${met} of ${pts.length} logged days met “${g.statement}”.`,
      detail:
        m.bandLow !== undefined && m.bandHigh !== undefined
          ? `The band is ${m.bandLow}–${m.bandHigh}${unitOf(m)}.`
          : m.target !== undefined
            ? `The target is ${m.evaluation === "at_most" ? "at most" : "at least"} ${m.target}${unitOf(m)}.`
            : "",
      n: pts.length,
      confidence: "clear",
      salience: 0.8,
    });
  }

  // ---- co-occurrence: a yes/no metric against each numeric one ------------
  // Co-occurrence is the weakest kind of finding here and the easiest to
  // over-read, so it ranks below everything else and only the strongest couple
  // are shown. Two metrics that both happen to be logged on the same days will
  // "correlate" perfectly and mean nothing.
  const cooccurrences: Finding[] = [];
  const flags = metrics.filter((m) => m.valueKind === "bool");
  const numerics = metrics.filter(
    (m) => m.valueKind !== "bool" && m.valueKind !== "rating",
  );
  for (const f of flags) {
    const onDays = new Set(
      series(entries, f.id)
        .filter((e) => e.value! > 0)
        .map((e) => e.observedOn),
    );
    if (onDays.size < SPLIT_MIN_N) continue;
    for (const m of numerics) {
      const pts = series(entries, m.id);
      const on = pts.filter((e) => onDays.has(e.observedOn)).map((e) => e.value!);
      const off = pts.filter((e) => !onDays.has(e.observedOn)).map((e) => e.value!);
      if (on.length < SPLIT_MIN_N || off.length < SPLIT_MIN_N) continue;
      const da = mean(on) - mean(off);
      const rel = mean(off) === 0 ? 0 : Math.abs(da) / Math.abs(mean(off));
      if (rel < FLAT_THRESHOLD) continue; // no difference worth a sentence
      cooccurrences.push({
        id: `co-${f.id}-${m.id}`,
        kind: "cooccurrence",
        metricId: m.id,
        headline: `${m.name} differs on days you logged ${f.name}.`,
        detail:
          `${round(mean(on), 2)}${unitOf(m)} across ${on.length} such days, ` +
          `against ${round(mean(off), 2)}${unitOf(m)} across ${off.length} others. ` +
          `That is a difference, not a cause${rel < 0.12 ? ", and at this sample size it is a coincidence until it survives another month" : ""}.`,
        n: on.length + off.length,
        confidence: rel < 0.12 ? "weak" : "clear",
        salience: Math.min(0.4, 0.2 + rel * 0.5),
      });
    }
  }
  cooccurrences.sort((a, b) => b.salience - a.salience);
  findings.push(...cooccurrences.slice(0, MAX_COOCCURRENCE));

  // ---- mood across sessions ----------------------------------------------
  const rated = sessions.filter(
    (s) => s.moodBefore !== null && s.moodAfter !== null,
  );
  if (rated.length >= MOOD_MIN_N) {
    const rose = rated.filter((s) => s.moodAfter! > s.moodBefore!).length;
    const fell = rated.filter((s) => s.moodAfter! < s.moodBefore!).length;
    findings.push({
      id: "session-mood",
      kind: "session-mood",
      headline: `Mood rose in ${rose} of ${rated.length} sessions rated at both ends.`,
      detail:
        `It fell in ${fell}${rated.length - rose - fell > 0 ? ` and was unchanged in ${rated.length - rose - fell}` : ""}. ` +
        `A single rating either side of one conversation is a thin measure; this is what was recorded, not what it means.`,
      n: rated.length,
      confidence: rated.length >= 6 ? "clear" : "weak",
      salience: 0.6,
    });
  }

  // ---- recurring topics ---------------------------------------------------
  for (const t of topics.recurring.slice(0, 3)) {
    findings.push({
      id: `topic-${t.label}`,
      kind: "topic",
      headline: `“${t.label}” came up in ${t.sessionCount} sessions.`,
      detail: `Sessions ${t.sessionOrdinals.join(", ")}, ${t.totalMentions} mentions in total, out of ${topics.sessionsAnalysed} sessions analysed.`,
      n: t.sessionCount,
      confidence: t.sessionCount >= 3 ? "clear" : "weak",
      salience: 0.7,
    });
  }

  // ---- the hole in the data ----------------------------------------------
  // Never suppressed. This is the honesty backstop: a screen that lists what
  // it found without saying what it could not see is a flattering screen.
  const unanalysed = sessions.length - topics.sessionsAnalysed;
  if (unanalysed > 0) {
    findings.push({
      id: "coverage-sessions",
      kind: "coverage",
      headline: `${unanalysed} of ${sessions.length} sessions have not been analysed.`,
      detail: `Everything above about topics covers ${topics.sessionsAnalysed} sessions, not all ${sessions.length}.`,
      n: sessions.length,
      confidence: "clear",
      salience: 0.65,
    });
  }

  findings.sort((a, b) => b.salience - a.salience || a.id.localeCompare(b.id));
  return { findings, windowDays, firstOn, lastOn, skippedMetrics };
}

/**
 * The 2–4 sentence opening. Deterministic; the optional model layer replaces
 * only this, and only using findings it was handed.
 */
export function headlineParagraph(a: Analysis): string {
  if (a.findings.length === 0) {
    return "There is not enough logged yet to say anything. This fills in as days are logged and sessions happen.";
  }
  const flat = a.findings.filter((f) => f.kind === "flat");
  const moved = a.findings.filter((f) => f.kind === "trend");
  const bits: string[] = [];

  if (moved.length > 0) {
    bits.push(
      moved
        .slice(0, 2)
        .map((f) => f.headline.replace(/\.$/, ""))
        .join("; ") + ".",
    );
  }
  if (flat.length > 0) {
    bits.push(
      flat.length === 1
        ? flat[0].headline
        : `${flat.length} of your metrics have not moved: ${flat.map((f) => f.headline.replace(" has not moved.", "")).join(", ")}.`,
    );
  }
  if (moved.length === 0 && flat.length === 0) {
    bits.push("No metric has enough logged days to show a direction yet.");
  }
  bits.push(
    `Computed over ${a.windowDays} logged day${a.windowDays === 1 ? "" : "s"}.`,
  );
  return bits.join(" ");
}

/** The block that says what the screen cannot do. Always rendered. */
export function limitsParagraph(a: Analysis): string {
  const parts = [
    `Everything above is a description of ${a.windowDays} logged day${a.windowDays === 1 ? "" : "s"}, not an explanation of them.`,
    "None of these are causes. Two things moving together is the only claim being made.",
  ];
  if (a.skippedMetrics.length > 0) {
    parts.push(
      `Not enough logged days to say anything about: ${a.skippedMetrics.join(", ")}.`,
    );
  }
  parts.push("A month is not long enough to be sure of any of it.");
  return parts.join(" ");
}
