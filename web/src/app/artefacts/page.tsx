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
import { TODAY } from "@/lib/fixtures";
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
import type { CbtArtefact } from "@/lib/cbt";
import type { Entry, Metric } from "@/lib/measurements";
import type { SessionLike } from "@/lib/timeline";

export default async function ArtefactsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; month?: string; kind?: string }>;
}) {
  const sp = await searchParams;
  const view = sp.view === "list" ? "list" : "calendar";

  // Read through the repository rather than importing fixtures directly. On a
  // machine with a writable disk this is the SQLite file; on a read-only host
  // it falls back to the fixtures with the same shape (lib/store).
  const { sessions, artefacts, transcripts, entries, metrics } =
    await getStore().read();

  const timeline = buildTimeline({ sessions, artefacts, transcripts, entries });
  const month =
    sp.month && timeline.months.includes(sp.month)
      ? sp.month
      : defaultMonth(timeline, TODAY);

  return (
    <div className="mx-auto max-w-4xl p-8">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Artefacts</h1>
        <nav aria-label="View" className="flex gap-2">
          <ViewLink href="/artefacts?view=calendar" on={view === "calendar"}>
            Calendar
          </ViewLink>
          <ViewLink href="/artefacts?view=list" on={view === "list"}>
            List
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
      ) : view === "calendar" ? (
        <CalendarView
          timeline={timeline}
          month={month}
          metrics={metrics}
          entries={entries}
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
}: {
  timeline: ReturnType<typeof buildTimeline>;
  month: string;
  metrics: Metric[];
  entries: Entry[];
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
        today={TODAY}
        metrics={metrics}
        entries={entries}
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
