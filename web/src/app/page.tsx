/**
 * / — the overview (docs/UI-HOME.md §2).
 *
 * A report, not a coach: it states what is true about the app's data, once,
 * without interpretation — except the one button into `/flow`. Server
 * component, zero client JS. Every number is produced by `home-summary.ts`
 * with its denominator or its date; an absent value renders "—", never "0".
 *
 * Written against `check-honesty.mjs` (G8) at the concept level: no streak by
 * another name, no calendar with future cells, no completion percentage.
 */
import Link from "next/link";
import { today, now } from "@/lib/today";
import { topicExtractions } from "@/lib/transcript-fixtures";
import { getStore } from "@/lib/store";
import { redirect } from "next/navigation";
import { aggregateTopics } from "@/lib/topic-analysis";
import { homeSummary, daysLoggedLine, dateSpan } from "@/lib/home-summary";
import { RecurrenceMarks } from "@/components/recurrence-marks";
import { PiemHomePanel } from "@/components/piem-home-panel";
import { AddNote } from "@/components/add-note";
import {
  coverageWord,
  isTrackable,
  routineForNow,
  untrackableNames,
} from "@/lib/routine-coverage";
import { plannedLine, untrackedLine, type Routine } from "@/lib/routines";
import { readAreas } from "@/lib/piem-summary";
import type { AreaId } from "@/lib/piem";

/**
 * Reads mutable data, so it must never be statically prerendered.
 *
 * Without this, `next build` renders the page once against the database as it
 * was AT BUILD TIME and serves that forever -- which made the store look
 * broken: a value saved through QuickLog was really in SQLite, but the page
 * kept showing the build-time snapshot. Caught by the persistence gate.
 */
export const dynamic = "force-dynamic";

/** How the routine card names the part of day a routine is for. */
const WHEN: Record<Routine["part"], string> = {
  morning: "This morning",
  evening: "This evening",
  other: "Any time",
};

export default async function Home() {
  // Topic extractions stay on fixtures for now: they are model output, not
  // data the person entered, and there is nothing yet that produces them.
  const store = getStore();
  const snap = await store.read();
  const { entries, goals, sessions, areas, piemRatings, piemLogs, metrics, goalAreas, metricAreas } = snap;
  const routines = snap.routines ?? [];
  const routineSteps = snap.routineSteps ?? [];
  const stepResponses = snap.stepResponses ?? [];

  // A blank, writable store means a fresh tester: send them to the guided
  // first-run rather than a Home full of "nothing yet". A read-only fixture
  // host is never redirected (there is nothing to set up there).
  const empty =
    snap.metrics.length === 0 &&
    snap.goals.length === 0 &&
    snap.areas.length === 0 &&
    snap.entries.length === 0 &&
    snap.sessions.length === 0;
  if (store.writable && empty) redirect("/first-run");

  const ordinalOf = (id: string) =>
    sessions.find((s) => s.id === id)?.ordinal ?? 0;
  const analysis = aggregateTopics(topicExtractions, {
    sessionsTotal: sessions.length,
    ordinalOf,
  });
  const s = homeSummary({ entries, today: today(), sessions, goals, analysis });

  const span = dateSpan(s.sessions.firstOn, s.sessions.lastOn);

  const metricAreaMap = new Map<string, AreaId[]>();
  for (const { metricId, areaId } of metricAreas) {
    metricAreaMap.set(metricId, [...(metricAreaMap.get(metricId) ?? []), areaId]);
  }
  const goalAreaMap = new Map<string, AreaId[]>();
  for (const { goalId, areaId } of goalAreas) {
    goalAreaMap.set(goalId, [...(goalAreaMap.get(goalId) ?? []), areaId]);
  }
  const readings = readAreas({
    areas, metrics, entries,
    metricAreas: metricAreaMap,
    goalAreas: goalAreaMap,
  });

  // the routine that fits now: not covered by today's rows and meant for this
  // part of the day (routine-coverage.ts) — a fact, never a deadline.
  const clock = now();
  const forNow = routineForNow(routines, routineSteps, {
    entries, piemRatings, stepResponses, today: today(),
  }, clock);
  // before 04:00 only evening routines are read against last night, so each
  // sentence says "tonight" only when every routine it speaks of is an
  // evening one (coverageWord, the same split the Habits strip makes)
  const nextRoutine = forNow.kind === "routine" ? forNow.routine : null;
  const untracked = untrackedLine(
    untrackableNames(routines, routineSteps),
    coverageWord(
      routines.filter(
        (r) => routineSteps.some((st) => st.routineId === r.id) && !isTrackable(r, routineSteps),
      ),
      clock,
    ) ?? "today",
  );
  const coveredWord = coverageWord(
    routines.filter((r) => isTrackable(r, routineSteps)),
    clock,
  );
  // none-fits: the routines still open are all for another part of the day
  const openWord =
    forNow.kind === "none-fits"
      ? coverageWord(
          routines.filter(
            (r) => r.part !== forNow.part && r.part !== "other" && isTrackable(r, routineSteps),
          ),
          clock,
        ) ?? "today"
      : "today";

  return (
    <div className="mx-auto max-w-3xl space-y-10 p-8">
      <header>
        <h1 className="mb-1 text-2xl font-semibold tracking-tight">Home</h1>
        <p className="text-sm text-neutral-400">
          What the app can honestly say it knows. Nothing here is a target.
        </p>
      </header>

      {/* the thing we're trying to move — first, before anything else */}
      {areas.length > 0 && (
        <PiemHomePanel
          readings={readings}
          areas={areas}
          initial={piemRatings}
          logs={piemLogs}
          today={today()}
        />
      )}

      {/* three tiles */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Tile
          value={s.logging.daysWithAnyEntry > 0 ? s.logging.daysWithAnyEntry : "—"}
          lines={[
            s.logging.daysWithAnyEntry > 0
              ? `of the last ${s.logging.windowDays} days have a log`
              : `nothing logged in the last ${s.logging.windowDays} days`,
            s.logging.todayHasEntry ? "logged today" : "nothing today",
          ]}
        />
        <Tile
          value={s.sessions.total > 0 ? s.sessions.total : "—"}
          lines={
            s.sessions.total > 0
              ? [
                  span ? `sessions · ${span}` : "sessions",
                  `${s.sessions.analysed} analysed`,
                ]
              : ["no sessions yet"]
          }
        />
        <Tile
          value={s.goals.total > 0 ? s.goals.total : "—"}
          lines={
            s.goals.total > 0
              ? ["goals", `${s.goals.withMeasure} with a measure`]
              : ["no goals yet"]
          }
        />
      </div>

      {/* routines: the one to run next, and the way to build/edit them */}
      <section className="rounded-lg border border-neutral-800 bg-neutral-950 p-5">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
            Routines
          </h2>
          <Link
            href="/goals/routines"
            className="text-xs text-neutral-400 underline hover:text-neutral-200"
          >
            {routines.length === 0 ? "Build one" : "Edit / add"}
          </Link>
        </div>
        {routines.length === 0 ? (
          <p className="text-sm text-neutral-400">
            You haven&apos;t built any routines yet. A routine is a short set of
            steps you can run together — an aspiration for the day, never a
            rule.{" "}
            <Link
              href="/goals/routines"
              className="text-neutral-200 underline hover:text-neutral-100"
            >
              Build a routine
            </Link>
            .
          </p>
        ) : nextRoutine ? (
          <>
            <p className="mb-3 text-sm text-neutral-200">
              {WHEN[nextRoutine.part]}:{" "}
              <span className="font-medium">{nextRoutine.name}</span>
              {plannedLine(nextRoutine.timeOfDay) && (
                <span className="ml-2 text-xs text-neutral-400">
                  {plannedLine(nextRoutine.timeOfDay)}
                </span>
              )}
            </p>
            <Link
              href={`/goals/routines/${nextRoutine.id}/run`}
              className="inline-block rounded bg-amber-700 px-5 py-2 text-sm font-medium text-amber-50 hover:bg-amber-600"
            >
              Run {nextRoutine.name}
            </Link>
          </>
        ) : (
          <p className="text-sm text-neutral-400">
            {forNow.kind === "all-covered"
              ? coveredWord
                ? `Every routine that ${coveredWord}'s entries can show is covered. `
                : "Every routine the entries can show is covered. "
              : forNow.kind === "none-fits"
                ? `None of the routines not yet covered ${openWord} is for the ${forNow.part}. `
                : ""}
            Run one any time from{" "}
            <Link
              href="/goals/routines"
              className="text-neutral-200 underline hover:text-neutral-100"
            >
              your routines
            </Link>
            .
          </p>
        )}
        {untracked && (
          <p className="mt-3 text-xs text-neutral-400">{untracked}</p>
        )}
      </section>

      <p className="text-sm text-neutral-400">
        Or go straight to{" "}
        <Link href="/goals" className="text-neutral-200 underline hover:text-neutral-100">
          Goals &amp; habits
        </Link>{" "}
        ·{" "}
        <Link href="/meditate" className="text-neutral-200 underline hover:text-neutral-100">
          Meditation
        </Link>{" "}
        ·{" "}
        <Link
          href="/sessions/analysis"
          className="text-neutral-200 underline hover:text-neutral-100"
        >
          Analysis
        </Link>
      </p>

      {/* "What keeps coming up" is hidden for now — it reads from session topic
          analysis, which has nothing to show until there are real sessions. */}

      {/* anything worth keeping an eye on — a common capture, folded away until
          you want it. Kept notes, never scored or counted. */}
      <section className="space-y-3">
        <AddNote source="self" collapsible summary="Worth an eye" />
        {snap.insights.length > 0 && (
          <ul className="space-y-2">
            {[...snap.insights]
              .reverse()
              .slice(0, 5)
              .map((i) => (
                <li
                  key={i.id}
                  className="rounded border border-neutral-800 bg-neutral-950 p-3 text-sm text-neutral-200"
                >
                  {i.text}
                  <span className="ml-2 text-[11px] text-neutral-400">
                    · {i.observedOn}
                  </span>
                </li>
              ))}
          </ul>
        )}
      </section>

      {/* activity */}
      <section className="space-y-2">
        <h2 className="text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
          Activity
        </h2>
        <p className="max-w-prose text-sm leading-relaxed text-neutral-400">
          {s.sessions.total > 0 && span
            ? `${s.sessions.total} session${s.sessions.total === 1 ? "" : "s"} between ${span}. `
            : "No sessions yet. "}
          {s.sessions.openCount > 0 &&
            `${s.sessions.openCount === 1 ? "The last one is" : `${s.sessions.openCount} are`} still open. `}
          {s.logging.daysWithAnyEntry > 0
            ? `Something was logged on ${daysLoggedLine(s.logging)}; ${
                s.logging.todayHasEntry
                  ? "today is logged too."
                  : "nothing yet for today."
              } `
            : "Nothing logged in the last 30 days. "}
          Meditation is not counted here — it saves nothing, deliberately.
        </p>
      </section>
    </div>
  );
}

function Tile({
  value,
  lines,
}: {
  value: number | string;
  lines: string[];
}) {
  return (
    <div className="rounded-lg border border-neutral-800 bg-neutral-950 p-4">
      <div className="text-2xl font-semibold tabular-nums text-neutral-100">
        {value}
      </div>
      {lines.map((l, i) => (
        <div key={i} className="text-xs text-neutral-400">
          {l}
        </div>
      ))}
    </div>
  );
}

function TopicList({
  summary,
  sessionsTotal,
}: {
  summary: ReturnType<typeof homeSummary>;
  sessionsTotal: number;
}) {
  if (sessionsTotal === 0) {
    return (
      <p className="text-sm text-neutral-400">
        Nothing yet — topics appear here once there are sessions to read.
      </p>
    );
  }
  if (summary.sessions.analysed === 0) {
    return (
      <p className="text-sm text-neutral-400">
        {sessionsTotal} session{sessionsTotal === 1 ? "" : "s"}, none analysed
        yet.
      </p>
    );
  }
  if (summary.recurring.length === 0) {
    return (
      <p className="text-sm text-neutral-400">
        Nothing has come up more than once. One session is not a pattern.
      </p>
    );
  }
  return (
    <div className="space-y-4">
      {summary.recurring.map((t) => {
        const quote = t.quotes[t.quotes.length - 1];
        return (
          <div key={t.label} className="space-y-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-sm text-neutral-200">“{t.label}”</span>
              <RecurrenceMarks topic={t} sessionsTotal={summary.sessions.total} />
              <span className="text-xs text-neutral-400">
                session{t.sessionCount === 1 ? "" : "s"}{" "}
                {t.sessionOrdinals.join(", ")}
              </span>
            </div>
            {quote && (
              <p className="text-xs text-neutral-400">
                “{quote.quote}”{" "}
                <span className="text-neutral-400">(s{quote.ordinal})</span>
              </p>
            )}
          </div>
        );
      })}
      {summary.singleSessionCount > 0 && (
        <details className="text-sm text-neutral-400">
          <summary className="cursor-pointer hover:text-neutral-200">
            {summary.singleSessionCount} more topic
            {summary.singleSessionCount === 1 ? "" : "s"} appeared in a single
            session each
          </summary>
          <p className="mt-2 text-xs text-neutral-400">
            One session is not a pattern — these are listed on{" "}
            <Link href="/sessions/analysis" className="underline">
              Analysis
            </Link>
            .
          </p>
        </details>
      )}
    </div>
  );
}
