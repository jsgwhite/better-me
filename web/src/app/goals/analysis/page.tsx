/**
 * /goals/analysis — the Habits "Analyse" landing.
 *
 * Two ways of reading the same four areas, stacked:
 *   1. Each area on its own — its per-measure gauges, over the last month. This
 *      is the single-area detail that used to expand inline on /goals; it lives
 *      here now so /goals stays a summary and the reading-in-depth is one place.
 *   2. What moves with your daily reading — the correlation stack.
 *
 * Every number comes from `piem-summary.ts` (the area read) or `correlation.ts`
 * (the associations); this component picks no thresholds and computes no
 * averages of its own, so the honesty guards live in one tested place. Areas
 * are read SEPARATELY — never blended into one score. A gauge is a position,
 * never a percentage.
 */
import Link from "next/link";
import { StepBackLink } from "@/components/step-tabs";
import { AreaIcon, Face, Gauge } from "@/components/piem";
import { Sparkline } from "@/components/sparkline";
import { areaById, type Area, type AreaId } from "@/lib/piem";
import { getStore } from "@/lib/store";
import { correlatePiem, describeAssoc, type Assoc } from "@/lib/correlation";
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

  // Split the correlation areas so the "not enough recorded yet" state is said
  // ONCE for all the areas that share it, instead of repeated per area.
  const correlations = correlatePiem({ areas, metrics, entries, piemRatings });
  const readyAreas = correlations.filter((ac) => ac.n >= MIN_DAYS);
  const notYetAreas = correlations.filter((ac) => ac.n < MIN_DAYS);

  return (
    <div className="mx-auto max-w-3xl p-8">
      <StepBackLink href="/goals" label="Habits" />
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Your areas</h1>
      <p className="mb-8 max-w-prose text-sm text-neutral-400">
        Two ways to read the four — each on its own, and what tends to move with
        your daily reading. Nothing is blended into a single score.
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

      {/* 2. what moves with the reading */}
      <section aria-labelledby="moves-h">
        <h2
          id="moves-h"
          className="mb-1 text-base font-medium text-neutral-100"
        >
          What moves with your read of the day
        </h2>
        <p className="mb-6 max-w-prose text-sm text-neutral-400">
          Your daily reading is the thing being explained; everything you track
          is checked against it. Two things moving together is the only claim
          here — never that one is the reason for the other.
        </p>

        {recorded === 0 || areas.length === 0 ? (
          <p className="max-w-prose text-sm text-neutral-400">
            Nothing recorded yet. Once you have logged your daily reading for a
            few days,{" "}
            <Link
              href="/goals/log"
              className="underline text-amber-500 hover:text-amber-400"
            >
              over on the day log
            </Link>
            , this is where it shows what tends to move with it.
          </p>
        ) : (
          <>
            <div className="space-y-8">
              {readyAreas.map((ac) => {
                const area = areaById(areas, ac.areaId);
                const claimable = ac.associations.filter(
                  (x) => x.assoc.kind !== "too-little",
                );
                const tooLittle = ac.associations.filter(
                  (x) => x.assoc.kind === "too-little",
                );
                return (
                  <section key={ac.areaId} aria-labelledby={`area-${ac.areaId}`}>
                    <div className="mb-2 flex items-center gap-2">
                      {area && <AreaIcon area={area} size={18} />}
                      <h3
                        id={`area-${ac.areaId}`}
                        className="text-sm font-medium text-neutral-100"
                      >
                        {ac.areaName}
                      </h3>
                      <span className="text-xs tabular-nums text-neutral-400">
                        n = {ac.n} recorded {ac.n === 1 ? "day" : "days"}
                      </span>
                    </div>

                    {claimable.length === 0 ? (
                      <p className="text-sm text-neutral-400">
                        Nothing has enough overlapping days to compare yet.
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {claimable.map((x) => (
                          <li
                            key={x.metricId}
                            className="text-sm leading-relaxed text-neutral-200"
                          >
                            {describeAssoc(x.assoc, ac.areaName, x.metricName)}
                          </li>
                        ))}
                      </ul>
                    )}

                    {ac.n >= MIN_DAYS && tooLittle.length > 0 && (
                      <p className="mt-2 text-xs text-neutral-400">
                        Not enough shared days yet to compare:{" "}
                        {tooLittle.map((x) => x.metricName).join(", ")}.
                      </p>
                    )}

                    {ac.n >= MIN_DAYS && claimable.length > 0 && (
                      <details className="mt-3">
                        <summary className="cursor-pointer text-xs text-neutral-400 hover:text-neutral-200">
                          Show the numbers
                        </summary>
                        <table className="mt-2 w-full text-left text-xs text-neutral-300">
                          <thead className="text-neutral-400">
                            <tr>
                              <th className="py-1 pr-4 font-normal">Tracked</th>
                              <th className="py-1 pr-4 font-normal">Relationship</th>
                              <th className="py-1 font-normal">n</th>
                            </tr>
                          </thead>
                          <tbody>
                            {claimable.map((x) => (
                              <tr key={x.metricId} className="border-t border-neutral-800">
                                <td className="py-1 pr-4">{x.metricName}</td>
                                <td className="py-1 pr-4 tabular-nums">
                                  {numberFor(x.assoc)}
                                </td>
                                <td className="py-1 tabular-nums">{nFor(x.assoc)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </details>
                    )}
                  </section>
                );
              })}
            </div>

            {notYetAreas.length > 0 && (
              <p className="mt-4 max-w-prose text-sm text-neutral-400">
                {readyAreas.length === 0
                  ? "Not enough recorded yet — keep logging your daily reading."
                  : `Not enough recorded yet for ${notYetAreas
                      .map((a) => a.areaName)
                      .join(", ")}.`}{" "}
                It takes {MIN_DAYS} days of readings for an area before anything
                can be said about what moves with it.
              </p>
            )}

            <section className="mt-8 rounded-lg border border-neutral-800 bg-neutral-950 p-4">
              <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
                What this cannot tell you
              </h3>
              <p className="max-w-prose text-xs leading-relaxed text-neutral-400">
                None of these are reasons — two things moving together, or a gap
                between two groups, is the whole claim. A month of days is a small
                sample, so treat anything here as a question to look at, not an
                answer. A rank runs −1 to 1; a gap is in reading points.
              </p>
            </section>
          </>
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
        {r.verdict === null ? (
          <span className="rounded border border-dashed border-neutral-700 px-1.5 text-[10px] text-neutral-400">
            nothing to read
          </span>
        ) : (
          <Face verdict={r.verdict} colour={r.area.colour} size={19} />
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

/** The auditable number behind a claim, in the claim's own units. */
function numberFor(a: Assoc): string {
  if (a.kind === "rank") return `ρ = ${a.rho.toFixed(2)}`;
  if (a.kind === "contrast")
    return `${a.withMean.toFixed(1)} vs ${a.withoutMean.toFixed(1)}`;
  return "—";
}

function nFor(a: Assoc): string {
  if (a.kind === "rank") return String(a.n);
  if (a.kind === "contrast") return `${a.withN} / ${a.withoutN}`;
  return String(a.kind === "too-little" ? a.n : 0);
}
