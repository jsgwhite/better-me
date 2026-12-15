/**
 * /analysis/patterns — what moves with your daily reading. The "Patterns" tab
 * of the Analysis place (#95); it was /goals/analysis/patterns, which now
 * redirects here.
 *
 * Split out of the areas page (now /analysis/areas): that is a dense per-area
 * report on its own already, and this section only earns its place once there are enough
 * recorded days to say anything — before that it was dead weight buried at
 * the bottom of a long page, and after that it was competing with the
 * per-area gauges for the same scroll. Its own page gives the correlation
 * stack room. The tab row always links here; with too few days the page says
 * so plainly.
 *
 * Every number still comes from `correlation.ts`; this component picks no
 * thresholds and computes no averages of its own.
 */
import Link from "next/link";
import { AnalysisTabs } from "@/components/analysis-tabs";
import { AreaIcon } from "@/components/piem";
import { areaById } from "@/lib/piem";
import { getStore } from "@/lib/store";
import { correlatePiem, describeAssoc, type Assoc } from "@/lib/correlation";
import { MIN_DAYS } from "@/lib/piem-summary";

export const dynamic = "force-dynamic";

export default async function PatternsPage() {
  const { areas, metrics, entries, piemRatings } = await getStore().read();
  const recorded = piemRatings.length;

  const correlations = correlatePiem({ areas, metrics, entries, piemRatings });
  const readyAreas = correlations.filter((ac) => ac.n >= MIN_DAYS);
  const notYetAreas = correlations.filter((ac) => ac.n < MIN_DAYS);

  return (
    <div className="mx-auto max-w-4xl p-8">
      <AnalysisTabs current="patterns" />
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">
        What moves with your read of the day
      </h1>
      <p className="mb-8 max-w-prose text-sm text-neutral-400">
        Your daily reading is the thing being explained; everything you track
        is checked against it. Two things moving together is the only claim
        here — never that one is the reason for the other.
      </p>

      {recorded === 0 || areas.length === 0 ? (
        <p className="max-w-prose text-sm text-neutral-400">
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
    </div>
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
