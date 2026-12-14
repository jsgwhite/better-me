/**
 * /piem — the daily reading's own page (#92).
 *
 * Logging today's reading used to live in two places (inside /goals/log above
 * the habits table, and behind a toggle on Home). It is one job, so it gets
 * one page: the entry form, plus a way to see the four areas, either as a
 * radar of the reading itself or as the area cards Home shows.
 *
 * The name stays PIEM (Physical, Intellectual, Emotional, Meaning) for now:
 * whether to rename it is Jason's call (#92), not this page's.
 *
 * With fewer than three areas a radar encloses nothing, so PiemRadar shows
 * only its table and the toggle calls that view "Table".
 *
 * The routine runner's reading step and the guided flow keep their own copy
 * of the entry form; they are not moved here.
 */
import Link from "next/link";
import { getStore } from "@/lib/store";
import { today } from "@/lib/today";
import { areaMaps, readAreas } from "@/lib/piem-summary";
import { previousReadingDay, readingFor } from "@/lib/radar";
import { PiemQuickEntry } from "@/components/piem-quick-entry";
import { PiemRadar } from "@/components/piem-radar";
import { PiemAreasSummary } from "@/components/piem-areas-summary";
import { PiemViewToggle } from "@/components/piem-view-toggle";

/** Reads mutable data, so never statically prerendered (see app/page.tsx). */
export const dynamic = "force-dynamic";

export default async function PiemPage() {
  const { areas, piemRatings, piemLogs, metrics, entries, metricAreas, goalAreas } =
    await getStore().read();
  const day = today();

  const heading = (
    <header>
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">PIEM</h1>
      <p className="max-w-prose text-sm text-neutral-400">
        Physical, Intellectual, Emotional, Meaning. A quick 1 to 10 read of how
        each area feels, as often as you like. It is your own read; nothing here grades it.
      </p>
    </header>
  );

  if (areas.length === 0) {
    return (
      <div className="mx-auto max-w-3xl space-y-8 p-8">
        {heading}
        <PiemQuickEntry areas={areas} initial={piemRatings} logs={piemLogs} today={day} />
      </div>
    );
  }

  const sorted = [...areas].sort((a, b) => a.sort - b.sort);
  const ids = sorted.map((a) => a.id);
  const prevDay = previousReadingDay(ids, piemRatings, day);

  const readings = readAreas({
    areas, metrics, entries,
    ...areaMaps(metricAreas, goalAreas),
  });

  return (
    <div className="mx-auto max-w-3xl space-y-8 p-8">
      {heading}

      <PiemQuickEntry areas={areas} initial={piemRatings} logs={piemLogs} today={day} />

      <PiemViewToggle
        radarLabel={sorted.length >= 3 ? "Radar" : "Table"}
        radar={
          // Always today, whatever day the form above is on: say so, so an
          // earlier day saved above is not read as a lost save.
          <div className="space-y-2">
            <p className="text-xs text-neutral-400" data-testid="piem-radar-day">
              This {sorted.length >= 3 ? "chart" : "table"} always shows
              today&apos;s reading ({day}), whatever day the form above is on.
            </p>
            <PiemRadar
              areas={sorted}
              values={readingFor(ids, piemRatings, day)}
              dayLabel="today"
              previous={
                prevDay
                  ? { label: prevDay, values: readingFor(ids, piemRatings, prevDay) }
                  : null
              }
            />
          </div>
        }
        scores={
          <div className="space-y-2">
            <p className="text-xs text-neutral-400">
              These cards read the habits linked to each area, not the 1 to 10
              reading above.
            </p>
            <PiemAreasSummary readings={readings} />
          </div>
        }
      />

      <p className="text-sm text-neutral-400">
        To see the reading over time,{" "}
        <Link href="/goals/analysis" className="underline text-amber-500 hover:text-amber-400">
          open the analysis
        </Link>
        .
      </p>
    </div>
  );
}
