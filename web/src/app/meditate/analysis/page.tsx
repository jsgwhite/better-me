/**
 * /meditate/analysis — what the app can say about sitting.
 *
 * This page is mostly about a gap, and says so plainly. The meditation player
 * saves NOTHING by design (docs/UI-MEDITATION.md) — no length, no style, no
 * mood before or after — so the only trace a sit leaves is the "Meditated"
 * yes/no in the daily log.
 *
 * Rather than draw four empty panels, it reports the one thing that is real
 * and names precisely what would have to be recorded to answer the rest. A
 * screen that lists what it found without saying what it could not see is a
 * flattering screen.
 */
import Link from "next/link";
import { AreaIcon, Gauge } from "@/components/piem";
import { Sparkline } from "@/components/sparkline";
import { getStore } from "@/lib/store";
import { areaById } from "@/lib/piem";
import { readMeasure } from "@/lib/piem-summary";

export const dynamic = "force-dynamic";

const MEDITATED = "m_meds";

export default async function MeditationAnalysisPage() {
  const { metrics, entries, areas, sits, insights, goals } =
    await getStore().read();
  const raised = insights.filter((i) => i.source === "meditation");
  const metric = metrics.find((m) => m.id === MEDITATED);
  const emotional = areaById(areas, "emotional");
  const reading = metric ? readMeasure(metric, entries) : null;

  const logged = entries.filter((e) => e.metricId === MEDITATED);
  const sat = logged.filter((e) => e.state === "logged" && e.value === 1).length;

  return (
    <div className="mx-auto max-w-3xl p-8">
      <div className="mb-1 flex items-center gap-3">
        {emotional && <AreaIcon area={emotional} size={26} />}
        <h1 className="text-2xl font-semibold tracking-tight">Meditation</h1>
      </div>
      <p className="mb-7 max-w-prose text-sm text-neutral-400">
        What sitting has left behind, and what it has not.
      </p>

      {reading === null || logged.length === 0 ? (
        <p className="rounded-lg border border-neutral-800 bg-neutral-950 p-4 text-sm text-neutral-400">
          Nothing logged yet. A sit shows up here once it is recorded in your
          daily log.
        </p>
      ) : (
        <section className="mb-8 rounded-lg border border-neutral-800 bg-neutral-950 p-4">
          <div className="mb-2 flex flex-wrap items-baseline gap-3">
            <h2 className="text-sm font-medium text-neutral-100">Days you sat</h2>
            <span className="text-xs tabular-nums text-neutral-400">
              n = {logged.length}
            </span>
          </div>
          <p className="mb-3 text-sm text-neutral-200">
            {sat} of {logged.length} logged days.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Gauge
              position={reading.position}
              label={`Meditated: ${reading.detail}`}
              width={140}
            />
            <span className="text-xs text-neutral-400">{reading.detail}</span>
          </div>
          {metric && (
            <div className="mt-4">
              <Sparkline metric={metric} entries={entries} days={30} />
            </div>
          )}
        </section>
      )}

      {/* Usefulness reads — the one thing a sit now saves, when given. */}
      <section
        aria-labelledby="useful-h"
        className="mb-8 rounded-lg border border-neutral-800 bg-neutral-950 p-4"
      >
        <div className="mb-2 flex flex-wrap items-baseline gap-3">
          <h2 id="useful-h" className="text-sm font-medium text-neutral-100">
            Usefulness recorded
          </h2>
          <span className="text-xs tabular-nums text-neutral-400">
            n = {sits.length}
          </span>
        </div>
        {sits.length === 0 ? (
          <p className="text-sm text-neutral-400">
            No usefulness read recorded yet — you can give one at the end of a
            sit.
          </p>
        ) : (
          <>
            <div className="flex flex-wrap gap-1.5">
              {[...sits].reverse().map((s) => (
                <span
                  key={s.id}
                  title={s.observedOn}
                  className="rounded border border-neutral-700 px-2 py-0.5 text-sm tabular-nums text-neutral-200"
                >
                  {s.useful}
                </span>
              ))}
            </div>
            <p className="mt-2 max-w-prose text-xs text-neutral-400">
              Each is your own read of one sit, 1 to 10 — a position, not a mark,
              and never averaged into a score.
            </p>
          </>
        )}
      </section>

      {/* What was raised during a sit — notes, and issues/habits attached. */}
      <section
        aria-labelledby="raised-h"
        className="mb-8 rounded-lg border border-neutral-800 bg-neutral-950 p-4"
      >
        <div className="mb-2 flex flex-wrap items-baseline gap-3">
          <h2 id="raised-h" className="text-sm font-medium text-neutral-100">
            Raised during a sit
          </h2>
          <span className="text-xs tabular-nums text-neutral-400">
            n = {raised.length}
          </span>
        </div>
        {raised.length === 0 ? (
          <p className="text-sm text-neutral-400">
            Nothing raised during a sit yet. Pause a sit to keep a note, raise
            an issue, or start a habit.
          </p>
        ) : (
          <ul className="space-y-3">
            {[...raised].reverse().map((i) => {
              const goal = i.goalId ? goals.find((g) => g.id === i.goalId) : null;
              const habit = i.metricId
                ? metrics.find((m) => m.id === i.metricId)
                : null;
              return (
                <li
                  key={i.id}
                  className="border-l-2 border-neutral-800 pl-3 text-sm text-neutral-200"
                >
                  <div>
                    {goal ? (
                      <Link
                        href={`/goals/${goal.id}`}
                        className="underline hover:text-amber-200"
                      >
                        {i.text}
                      </Link>
                    ) : (
                      i.text
                    )}
                    <span className="ml-2 text-[11px] text-neutral-400">
                      · {i.observedOn}
                      {goal ? " · raised as a goal" : ""}
                    </span>
                  </div>
                  {habit && (
                    <div className="mt-2">
                      <Sparkline metric={habit} entries={entries} days={30} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* The gap, stated rather than hidden. */}
      <section className="rounded-lg border border-neutral-700 bg-neutral-950 p-4">
        <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
          What this cannot tell you
        </h2>
        <p className="mb-3 max-w-prose text-sm leading-relaxed text-neutral-300">
          Beyond a usefulness read and any note you chose to keep, the player
          saves nothing about a sit — deliberately. So these questions still
          have no answer here:
        </p>
        <ul className="mb-3 space-y-1.5 text-sm text-neutral-400">
          <li>· how long you actually sat, as opposed to how long you chose</li>
          <li>· which background sound or voice you keep coming back to</li>
          <li>· how you felt before against after</li>
          <li>· whether you stopped early, and when</li>
        </ul>
        <p className="max-w-prose text-xs leading-relaxed text-neutral-400">
          Answering any of them means the player recording it, which is a real
          decision with a real cost: right now you can sit without the app
          keeping anything. The one thing already visible is whether sleep and
          mood differ on the days you sat — that is on the{" "}
          <Link
            href="/artefacts?view=analysis"
            className="underline text-amber-500 hover:text-amber-400"
          >
            analysis
          </Link>
          , computed from your own numbers.
        </p>
      </section>

      <p className="mt-6 text-sm text-neutral-400">
        <Link href="/meditate" className="underline text-amber-500 hover:text-amber-400">
          Sit for ten minutes
        </Link>
      </p>
    </div>
  );
}
