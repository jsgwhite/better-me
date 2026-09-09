/**
 * /artefacts — the artefact library, with the timeline as its calendar view
 * (docs/UI-ARTEFACTS.md).
 *
 * Server component. `?view=calendar|list`, `?month=YYYY-MM` and `?kind=` are
 * plain query params read on the server, so both views are shareable URLs, the
 * month nav is real links rather than client routing, and the list view ships
 * zero client JS. Only the calendar's chalk frame needs the DOM, so only that
 * is an island.
 *
 * Nothing is created or edited here yet — artefacts are produced in sessions.
 * The page says so rather than showing a disabled "New" button.
 */
import Link from "next/link";
import { getStore } from "@/lib/store";
import { today } from "@/lib/today";
import {
  buildTimeline,
  defaultMonth,
  eventsByDay,
  eventsInMonth,
  monthGrid,
  monthLabel,
  monthShortLabel,
  siblingMonths,
  dayLabel,
  ARTEFACT_GLYPH,
  ARTEFACT_KINDS,
  type TimelineEvent,
} from "@/lib/timeline";
import { ChalkCalendar } from "@/components/chalk-calendar";
import { ArtefactCard } from "@/components/artefact-card";
import { topicExtractions } from "@/lib/transcript-fixtures";
import { aggregateTopics } from "@/lib/topic-analysis";
import {
  analyse,
  headlineParagraph,
  limitsParagraph,
  type Finding,
} from "@/lib/analysis";
import type { CbtArtefact } from "@/lib/cbt";
import type { Entry, Goal, Metric } from "@/lib/measurements";
import type { Area } from "@/lib/piem";
import type { PiemRating } from "@/lib/store/types";
import type { SessionLike } from "@/lib/timeline";

/**
 * Reads mutable data, so it must never be statically prerendered.
 *
 * Without this, `next build` renders the page once against the database as it
 * was AT BUILD TIME and serves that forever -- which made the store look
 * broken: a value saved through QuickLog was really in SQLite, but the page
 * kept showing the build-time snapshot. Caught by the persistence gate.
 */
export const dynamic = "force-dynamic";

export default async function ArtefactsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; month?: string; kind?: string }>;
}) {
  const sp = await searchParams;
  const view =
    sp.view === "list" ? "list" : sp.view === "analysis" ? "analysis" : "calendar";

  // Read through the repository rather than importing fixtures directly. On a
  // machine with a writable disk this is the SQLite file; on a read-only host
  // it falls back to the fixtures with the same shape (lib/store).
  const { sessions, artefacts, transcripts, entries, metrics, goals, piemRatings, areas } =
    await getStore().read();

  const timeline = buildTimeline({ sessions, artefacts, transcripts, entries });
  const month =
    sp.month && timeline.months.includes(sp.month)
      ? sp.month
      : defaultMonth(timeline, today());

  return (
    <div className="mx-auto max-w-4xl p-8">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Calendar</h1>
        <nav aria-label="View" className="flex gap-2">
          <ViewLink href="/artefacts?view=calendar" on={view === "calendar"}>
            Calendar
          </ViewLink>
          <ViewLink href="/artefacts?view=list" on={view === "list"}>
            List
          </ViewLink>
          <ViewLink href="/artefacts?view=analysis" on={view === "analysis"}>
            Analysis
          </ViewLink>
        </nav>
      </div>
      <p className="mb-7 max-w-prose text-sm text-neutral-400">
        Everything captured, kept. The calendar shows it by day — hover or focus
        anything for more. Nothing here is counted or scored.
      </p>

      {timeline.events.length === 0 ? (
        <p className="text-sm text-neutral-400">
          Nothing captured yet. Artefacts appear here as sessions produce them.
        </p>
      ) : view === "analysis" ? (
        <AnalysisView
          metrics={metrics}
          entries={entries}
          goals={goals}
          sessions={sessions}
        />
      ) : view === "calendar" ? (
        <CalendarView
          timeline={timeline}
          month={month}
          metrics={metrics}
          entries={entries}
          piemRatings={piemRatings}
          areas={areas}
        />
      ) : (
        <ListView kind={sp.kind} artefacts={artefacts} sessions={sessions} />
      )}
    </div>
  );
}

function ViewLink({
  href,
  on,
  children,
}: {
  href: string;
  on: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={on ? "page" : undefined}
      className={`rounded border px-3 py-1 text-[13px] ${
        on
          ? "border-amber-600 bg-amber-950/40 text-amber-200"
          : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
      }`}
    >
      {children}
    </Link>
  );
}

function CalendarView({
  timeline,
  month,
  metrics,
  entries,
  piemRatings,
  areas,
}: {
  timeline: ReturnType<typeof buildTimeline>;
  month: string;
  metrics: Metric[];
  entries: Entry[];
  piemRatings: PiemRating[];
  areas: Area[];
}) {
  const weeks = monthGrid(month);
  const byDay = eventsByDay(timeline);
  const days = [...byDay.entries()].map(([on, events]) => ({ on, events }));
  const { prev, next } = siblingMonths(timeline, month);
  const monthEvents = eventsInMonth(timeline, month);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div className="flex items-baseline gap-4">
          {prev ? (
            <Link
              href={`/artefacts?view=calendar&month=${prev}`}
              className="text-sm text-neutral-400 hover:text-neutral-200"
            >
              ‹ {monthShortLabel(prev)}
            </Link>
          ) : (
            <span className="text-sm text-neutral-600">‹</span>
          )}
          <h2 className="text-lg font-medium text-neutral-100">
            {monthLabel(month)}
          </h2>
          {next ? (
            <Link
              href={`/artefacts?view=calendar&month=${next}`}
              className="text-sm text-neutral-400 hover:text-neutral-200"
            >
              {monthShortLabel(next)} ›
            </Link>
          ) : (
            <span className="text-sm text-neutral-600">›</span>
          )}
        </div>
        <p className="text-[11px] text-neutral-400">
          ◈ session · {ARTEFACT_KINDS.map((k) => ARTEFACT_GLYPH[k].glyph).join(" ")}{" "}
          artefacts · ◉ transcript · · logged day
        </p>
      </div>

      <ChalkCalendar
        month={month}
        weeks={weeks}
        days={days}
        today={today()}
        metrics={metrics}
        entries={entries}
        piemRatings={piemRatings}
        areas={areas}
      />

      {/* G-D2 for the calendar: the picture is decoration over a readable list. */}
      <details className="text-sm">
        <summary className="cursor-pointer text-neutral-400 hover:text-neutral-200">
          Show the list for {monthLabel(month)}
        </summary>
        {monthEvents.length === 0 ? (
          <p className="mt-2 text-sm text-neutral-400">
            Nothing in this month.
          </p>
        ) : (
          <ul className="mt-2 space-y-1">
            {monthEvents.map((e) => (
              <li key={e.id} className="flex gap-3 text-[13px]">
                <span className="w-14 shrink-0 tabular-nums text-neutral-400">
                  {dayLabel(e.on)}
                </span>
                <span className="text-neutral-200">{describeEvent(e)}</span>
              </li>
            ))}
          </ul>
        )}
      </details>
    </section>
  );
}

function describeEvent(e: TimelineEvent): string {
  switch (e.kind) {
    case "session":
      return `◈ Session ${e.ordinal}${e.status === "in_progress" ? " (in progress)" : ""}`;
    case "artefact":
      return `${ARTEFACT_GLYPH[e.artefactKind].glyph} ${e.title} — ${e.headline}`;
    case "transcript":
      return `◉ Transcript from session ${e.sessionOrdinal ?? "?"}`;
    case "log":
      return `· Logged ${e.metricIds.length} metric${e.metricIds.length === 1 ? "" : "s"}`;
  }
}

function ListView({
  kind,
  artefacts,
  sessions,
}: {
  kind?: string;
  artefacts: CbtArtefact[];
  sessions: SessionLike[];
}) {
  const valid = ARTEFACT_KINDS.includes(kind as CbtArtefact["kind"])
    ? (kind as CbtArtefact["kind"])
    : null;

  const ordered = [...artefacts].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  const shown = valid ? ordered.filter((a) => a.kind === valid) : ordered;

  const ownerOf = new Map<string, number>();
  for (const s of sessions) {
    for (const id of s.artefactIds) ownerOf.set(id, s.ordinal);
  }
  const sessionIdOf = new Map<string, string>();
  for (const s of sessions) {
    for (const id of s.artefactIds) sessionIdOf.set(id, s.id);
  }

  return (
    <section className="space-y-5">
      <nav aria-label="Filter by kind" className="flex flex-wrap gap-2">
        <FilterChip href="/artefacts?view=list" on={!valid}>
          All {artefacts.length}
        </FilterChip>
        {ARTEFACT_KINDS.map((k) => {
          const n = artefacts.filter((a) => a.kind === k).length;
          if (n === 0) return null;
          return (
            <FilterChip
              key={k}
              href={`/artefacts?view=list&kind=${k}`}
              on={valid === k}
            >
              {ARTEFACT_GLYPH[k].glyph} {ARTEFACT_GLYPH[k].label} {n}
            </FilterChip>
          );
        })}
      </nav>

      <ul className="space-y-4">
        {shown.map((a) => {
          const ordinal = ownerOf.get(a.id);
          const sid = sessionIdOf.get(a.id);
          return (
            <li key={a.id} id={`a-${a.id}`} className="scroll-mt-8">
              <div className="mb-1.5 flex flex-wrap items-baseline gap-x-3 text-[11px] text-neutral-400">
                <span className="tabular-nums">
                  {dayLabel(a.createdAt.slice(0, 10))}
                </span>
                <span>
                  {ARTEFACT_GLYPH[a.kind].glyph} {ARTEFACT_GLYPH[a.kind].label}
                </span>
                {ordinal !== undefined && sid ? (
                  <Link
                    href={`/sessions/${sid}`}
                    className="ml-auto text-amber-500 hover:text-amber-400"
                  >
                    ↗ session {ordinal}
                  </Link>
                ) : (
                  <span className="ml-auto">not tied to a session</span>
                )}
              </div>
              <ArtefactCard artefact={a} />
            </li>
          );
        })}
      </ul>

      <p className="text-xs text-neutral-400">
        Artefacts are captured in sessions. Adding and editing them here comes
        with saving.
      </p>
    </section>
  );
}

function FilterChip({
  href,
  on,
  children,
}: {
  href: string;
  on: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={on ? "page" : undefined}
      className={`rounded border px-2.5 py-1 text-[12px] ${
        on
          ? "border-amber-600 bg-amber-950/40 text-amber-200"
          : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
      }`}
    >
      {children}
    </Link>
  );
}


/**
 * The Analysis view (docs/PROPOSAL-ANALYSIS.md).
 *
 * Replaces the calendar in the same slot rather than drawing over it: the
 * calendar is not context for the analysis, and a panel over a grid is
 * unreadable at these sizes.
 *
 * Every number here comes from `lib/analysis.ts`. This component chooses no
 * thresholds and computes no averages — if it did, the honesty rules would be
 * in JSX where they cannot be tested.
 */
function AnalysisView({
  metrics,
  entries,
  goals,
  sessions,
}: {
  metrics: Metric[];
  entries: Entry[];
  goals: Goal[];
  sessions: SessionLike[];
}) {
  const topics = aggregateTopics(topicExtractions, {
    sessionsTotal: sessions.length,
    ordinalOf: (id) => sessions.find((s) => s.id === id)?.ordinal ?? 0,
  });
  const a = analyse({ metrics, entries, goals, sessions, topics });

  return (
    <section className="space-y-6">
      <p className="max-w-prose text-[15px] leading-relaxed text-neutral-200">
        {headlineParagraph(a)}
      </p>

      {a.findings.length > 0 && (
        <ul className="space-y-3">
          {a.findings.map((f) => (
            <li key={f.id}>
              <FindingCard finding={f} />
            </li>
          ))}
        </ul>
      )}

      <section className="rounded-lg border border-neutral-800 bg-neutral-950 p-4">
        <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
          What this cannot tell you
        </h3>
        <p className="max-w-prose text-xs leading-relaxed text-neutral-400">
          {limitsParagraph(a)}
        </p>
      </section>
    </section>
  );
}

const FINDING_LABEL: Record<Finding["kind"], string> = {
  trend: "Trend",
  flat: "No change",
  goal: "Against a goal",
  cooccurrence: "Together",
  topic: "Recurring",
  "session-mood": "Sessions",
  coverage: "Gap in the data",
};

function FindingCard({ finding: f }: { finding: Finding }) {
  return (
    <article
      className={`rounded-lg border bg-neutral-950 p-4 ${
        f.kind === "coverage"
          ? "border-neutral-700"
          : "border-neutral-800"
      }`}
    >
      <div className="mb-1.5 flex flex-wrap items-baseline gap-x-3">
        <span className="text-[10px] uppercase tracking-widest text-neutral-400">
          {FINDING_LABEL[f.kind]}
        </span>
        {/* n is never optional and never a footnote */}
        <span className="text-[10px] tabular-nums text-neutral-400">
          n = {f.n}
        </span>
        {f.confidence === "weak" && (
          <span className="rounded border border-neutral-700 px-1.5 text-[10px] text-neutral-400">
            weak
          </span>
        )}
      </div>
      <p className="text-sm font-medium text-neutral-100">{f.headline}</p>
      {f.detail && (
        <p className="mt-1 max-w-prose text-xs leading-relaxed text-neutral-400">
          {f.detail}
        </p>
      )}
    </article>
  );
}
