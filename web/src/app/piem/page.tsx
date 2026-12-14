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
 * The routine runner's reading step and the guided flow keep their own copy
 * of the entry form; they are not moved here.
 */
import Link from "next/link";
import { getStore } from "@/lib/store";
import { today } from "@/lib/today";
import { readAreas } from "@/lib/piem-summary";
import { previousReadingDay, readingFor } from "@/lib/radar";
import type { AreaId } from "@/lib/piem";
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

  return (
    <div className="mx-auto max-w-3xl space-y-8 p-8">
      {heading}

      <PiemQuickEntry areas={areas} initial={piemRatings} logs={piemLogs} today={day} />

      <PiemViewToggle
        radar={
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
