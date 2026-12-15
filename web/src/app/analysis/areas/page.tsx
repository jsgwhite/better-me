/**
 * /analysis/areas — the "Your areas" tab of the Analysis place (#95). It was
 * /goals/analysis, the Habits "Analyse" step, which now redirects here; the
 * Habits step row still links to it.
 *
 * The per-area report: each area on its own, its per-measure gauges over the
 * last month, and a sparkline of the actual daily readings next to its name.
 * This is the single-area detail that used to expand inline on /goals; it
 * lives here now so /goals stays a summary and the reading-in-depth is one
 * place.
 *
 * "What moves with the daily reading" — the correlation stack — is a
 * separate page (./patterns) linked from a doorway section at the bottom.
 * It used to be a second half of THIS page, but it only says anything once
 * there are enough recorded days, so folding it in here meant either a long
 * page with a dead section at the bottom, or a long page competing for the
 * same scroll once it had something to say. Splitting it out fixes both.
 *
 * Every number comes from `piem-summary.ts` (the area read) or `correlation.ts`
 * (whether the doorway below has anything to point at); this component picks
 * no thresholds and computes no averages of its own, so the honesty guards
 * live in one tested place. Areas are read SEPARATELY — never blended into
 * one score. A gauge is a position, never a percentage.
 */
import Link from "next/link";
import { AnalysisTabs } from "@/components/analysis-tabs";
import { AreaIcon, Gauge } from "@/components/piem";
import { Sparkline } from "@/components/sparkline";
import { type Area, type AreaId } from "@/lib/piem";
import { getStore } from "@/lib/store";
import { correlatePiem } from "@/lib/correlation";
import { readAreas, MIN_DAYS, type AreaReading } from "@/lib/piem-summary";
import { today as todayISO } from "@/lib/today";
import type { Entry, Goal, Metric } from "@/lib/measurements";
import type { PiemRating } from "@/lib/store/types";

/**
 * Sparkline is Entry[]/Metric-shaped (built for logged metrics); a PIEM
 * reading is a plain {areaId, observedOn, value}. Rather than forking the
 * chart, adapt the one area's ratings into that same shape — same 30-day
 * window, same "fewer than 2 points draws nothing" rule, just relabelled.
 */
function areaSparkline(area: Area, ratings: PiemRating[], endOn: string) {
  const entries: Entry[] = ratings
    .filter((r) => r.areaId === area.id)
    .map((r) => ({ metricId: area.id, observedOn: r.observedOn, state: "logged", value: r.value }));
  const metric: Metric = { id: area.id, name: area.name, valueKind: "rating", evaluation: "none" };
  return <Sparkline metric={metric} entries={entries} endOn={endOn} width={72} height={22} />;
}

export const dynamic = "force-dynamic";

export default async function GoalsAnalysisPage({
  searchParams,
}: {
  searchParams: Promise<{ area?: string }>;
}) {
  const sp = await searchParams;
  const { areas, metrics, entries, piemRatings, goals, goalAreas, metricAreas } =
    await getStore().read();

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
  const recorded = piemRatings.length;
  const today = todayISO();

  // Whether the patterns page has anything to say yet — enough to decide
  // between a live teaser and a "not yet" one, not enough to duplicate its
  // per-area breakdown here.
  const correlations = correlatePiem({ areas, metrics, entries, piemRatings });
  const patternsReady = correlations.some((ac) => ac.n >= MIN_DAYS);

  return (
    <div className="mx-auto max-w-4xl p-8">
      <AnalysisTabs current="areas" />
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Your areas</h1>
      <p className="mb-8 max-w-prose text-sm text-neutral-400">
        Two ways to read the four — each on its own, and what tends to move with
        your daily reading. Nothing is blended into a single score. The same
        areas are shown on{" "}
        <Link href="/goals" className="underline text-amber-500 hover:text-amber-400">
          Habits
        </Link>
        .
      </p>

      {/* 1. each area on its own */}
      <section aria-labelledby="each-area-h" className="mb-12">
        <h2
          id="each-area-h"
          className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400"
        >
          Each area, over the last month
        </h2>
        {areas.length === 0 ? (
          <p className="text-sm text-neutral-400">
            No areas set up yet, so there is nothing to read here.
          </p>
        ) : (
          <ul className="space-y-3">
            {readings.map((r) => (
              <li key={r.area.id}>
                <AreaDetail
                  reading={r}
                  goals={goals}
                  goalAreaMap={goalAreaMap}
                  defaultOpen={sp.area === r.area.id}
                  piemRatings={piemRatings}
                  today={today}
                />
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 max-w-prose text-xs text-neutral-400">
          A mark near the right end means that measure is going the way you said
          you wanted. It is a position, not a percentage — a yes/no habit and a
          number of hours cannot share a scale, so they share a direction
          instead.
        </p>
      </section>

      {/* 2. what moves with the reading — its own page now (was buried at
          the bottom of this one, and useless until there's enough data to
          say anything). This is just the doorway to it. */}
      <section
        aria-labelledby="moves-h"
        className="rounded-lg border border-neutral-800 bg-neutral-950 p-4"
      >
        <h2 id="moves-h" className="text-sm font-medium text-neutral-100">
          What moves with your read of the day
        </h2>
        {recorded === 0 || areas.length === 0 ? (
          <p className="mt-1 max-w-prose text-sm text-neutral-400">
            Nothing recorded yet. Once you have logged your daily reading for a
            few days,{" "}
            <Link
              href="/piem"
              className="underline text-amber-500 hover:text-amber-400"
            >
              on the PIEM page
            </Link>
            , this is where it shows what tends to move with it.
          </p>
        ) : patternsReady ? (
          <p className="mt-1 text-sm text-neutral-400">
            {recorded} readings recorded.{" "}
            <Link
              href="/analysis/patterns"
              className="underline text-amber-500 hover:text-amber-400"
            >
              See what tends to move with it
            </Link>
            .
          </p>
        ) : (
          <p className="mt-1 max-w-prose text-sm text-neutral-400">
            Not enough recorded yet — it takes {MIN_DAYS} days of readings for
            an area before anything can be said about what moves with it.
          </p>
        )}
      </section>
    </div>
  );
}

/**
 * One area's read in depth — moved here from /goals. A collapsible section so
 * the whole stack is scannable; the one linked from an area card (?area=id)
 * opens by default. No blended score; each measure is a position with its
 * own gauge, and a measure with no target is read by direction only.
 */
function AreaDetail({
  reading: r,
  goals,
  goalAreaMap,
  defaultOpen,
  piemRatings,
  today,
}: {
  reading: AreaReading;
  goals: Goal[];
  goalAreaMap: Map<string, AreaId[]>;
  defaultOpen: boolean;
  piemRatings: PiemRating[];
  today: string;
}) {
  const mine = goals.filter((g) =>
    (goalAreaMap.get(g.id) ?? []).includes(r.area.id),
  );
  return (
    <details
      open={defaultOpen}
      className="rounded-lg border border-neutral-800 bg-neutral-950 p-4"
    >
      <summary className="flex cursor-pointer items-center gap-2.5">
        <AreaIcon area={r.area} size={20} />
        <span className="text-sm font-medium text-neutral-100">{r.area.name}</span>
        {areaSparkline(r.area, piemRatings, today)}
        {r.verdict === null && (
          <span className="rounded border border-dashed border-neutral-700 px-1.5 text-[10px] text-neutral-400">
            nothing to read
          </span>
        )}
      </summary>

      <div className="mt-3">
        {r.measures.length === 0 ? (
          <p className="text-sm text-neutral-400">
            Nothing is measuring this area yet.
            {mine.length > 0 &&
              ` ${mine.length} goal${mine.length === 1 ? " sits" : "s sit"} here without one.`}
          </p>
        ) : (
          <ul className="space-y-2 border-l-2 border-neutral-800 pl-3.5">
            {r.measures.map((m) => (
              <li key={m.metricId} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="w-24 shrink-0 truncate text-xs text-neutral-300">
                  {m.name}
                </span>
                <Gauge position={m.position} label={`${m.name}: ${m.detail}`} width={110} />
                <span className="text-xs tabular-nums text-neutral-400">{m.detail}</span>
                {m.basis === "direction" && (
                  <span className="rounded border border-neutral-700 px-1.5 text-[10px] text-neutral-400">
                    no target
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}

        {mine.length > 0 && (
          <ul className="mt-3 space-y-1 border-t border-neutral-900 pt-3">
            {mine.map((g) => (
              <li key={g.id} className="text-xs text-neutral-400">
                {g.statement}
                {!g.metricId && (
                  <span className="ml-2 italic">not measured — deliberately</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}
